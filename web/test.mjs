// tobler-web's own tests: what's served and the /hosted door. No network.
import assert from "node:assert/strict";
import { hosted, runs } from "./worker.js";
import worker from "./worker.js";
import { encodeRun } from "../js/share.js";
import { runIdOf } from "../js/storedruns.js";
import { served } from "./build.mjs";

// What's served.
const s = served(["index.html", "js/core.js", "eval/replay/R1/expected.json", "scripts/x.mjs", "test/a.mjs", "worker/worker.js",
  "web/worker.js", "mcp/worker.js", "mcp/tools.json", "docs/decisions.md", ".github/workflows/a.yml", ".nojekyll", "CLAUDE.md", "README.md", "package.json",
  "package-lock.json", "_headers", "data/eval_set.csv", "data/ref/towns/x.json", "oauth.html", "robots.txt", "skills/a/SKILL.md",
  "skills/ntr-screening/SKILL.md", "skills/place-finding/operations.md", "skills/developable-area/SKILL.md", "skills/video-briefing/SKILL.md", "skills/cartography/SKILL.md"]);
// Skills the model reads are never served (B3); the ones code runs in the page are.
assert.deepEqual(s, ["index.html", "js/core.js", "data/ref/towns/x.json", "oauth.html", "robots.txt",
  "skills/developable-area/SKILL.md", "skills/video-briefing/SKILL.md", "skills/cartography/SKILL.md"]);

// The /hosted door.
let seen = null;
const fake = async (url, init) => { seen = { url, init }; return new Response("body", { status: 206, headers: { "content-type": "application/octet-stream", "content-range": "bytes 0-3/10", "set-cookie": "x=1", "access-control-allow-origin": "https://asktobler.com" } }); };
const req = (path, init = {}) => new Request("https://tobler-web.example" + path, init);

let r = await hosted(req("/hosted/osm/uk.json?v=1", { headers: { range: "bytes=0-3", cookie: "a=b", authorization: "Bearer z" } }), fake);
assert.equal(seen.url, "https://data.asktobler.com/osm/uk.json?v=1");
assert.equal(seen.init.headers.get("range"), "bytes=0-3");
assert.equal(seen.init.headers.get("cookie"), null, "no cookies passed on");
assert.equal(seen.init.headers.get("authorization"), null, "no tokens passed on");
assert.equal(r.status, 206);
assert.equal(r.headers.get("content-range"), "bytes 0-3/10");
assert.equal(r.headers.get("set-cookie"), null);
assert.equal(r.headers.get("access-control-allow-origin"), null);
assert.equal(r.headers.get("cross-origin-resource-policy"), "same-origin");
assert.equal(await r.text(), "body");

// The voice (16 Dec): Tobler's own voiceBucket through the TOBLER_ASSETS binding, never the atlas's host.
const store = { "voice/kokoro-82m-v1.0/onnx/model_quantized.onnx": "0123456789", "voice/kokoro-82m-v1.0/manifest.json": "{}" };
const voiceBucket = { asked: [], async get(key, opts) {
  this.asked.push(key);
  if (!(key in store)) return null;
  const body = store[key], rng = opts?.range?.get?.("range");
  const m = rng && /^bytes=(\d+)-(\d+)$/.exec(rng);
  const range = m ? { offset: +m[1], length: +m[2] - +m[1] + 1 } : undefined;
  const text = range ? body.slice(range.offset, range.offset + range.length) : body;
  return { size: body.length, httpEtag: '"e1"', range, body: new Response(text).body, writeHttpMetadata: (h) => h.set("content-type", "application/octet-stream") };
} };
seen = null;
r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx"), fake, { TOBLER_ASSETS: voiceBucket });
assert.equal(seen, null, "the voice never goes to the atlas's host");
assert.equal(r.status, 200); assert.equal(await r.text(), "0123456789");
assert.equal(r.headers.get("etag"), '"e1"'); assert.equal(r.headers.get("content-length"), "10");
assert.match(r.headers.get("cache-control"), /immutable/, "a versioned voice file may be kept");
assert.equal(r.headers.get("cross-origin-resource-policy"), "same-origin");
r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx", { headers: { range: "bytes=2-5", cookie: "a=b" } }), fake, { TOBLER_ASSETS: voiceBucket });
assert.equal(r.status, 206); assert.equal(await r.text(), "2345"); assert.equal(r.headers.get("content-range"), "bytes 2-5/10");
r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/manifest.json"), fake, { TOBLER_ASSETS: voiceBucket });
assert.equal(r.headers.get("cache-control"), "no-cache", "the manifest isn't kept");
r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/voices/xx.bin"), fake, { TOBLER_ASSETS: voiceBucket });
assert.equal(r.status, 404);
r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/config.json"), fake, {});
assert.equal(r.status, 503, "no binding: says so, and doesn't fall back to the atlas");
assert.equal(seen, null);
r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/config.json", { method: "HEAD" }), fake, { TOBLER_ASSETS: voiceBucket });
assert.equal(r.status, 404);

// Any page may read the voice (16 Dec ~21:30): github.io reads asktobler.com's copy cross-origin.
for (const [what, res] of [
  ["a file", await hosted(req("/hosted/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx"), fake, { TOBLER_ASSETS: voiceBucket })],
  ["a range", await hosted(req("/hosted/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx", { headers: { range: "bytes=2-5" } }), fake, { TOBLER_ASSETS: voiceBucket })],
  ["a missing file", await hosted(req("/hosted/voice/kokoro-82m-v1.0/voices/xx.bin"), fake, { TOBLER_ASSETS: voiceBucket })],
  ["no bucket", await hosted(req("/hosted/voice/kokoro-82m-v1.0/config.json"), fake, {})],
]) assert.equal(res.headers.get("access-control-allow-origin"), "*", `the voice allows any page: ${what}`);
r = await hosted(req("/hosted/osm/uk.json"), fake);
assert.equal(r.headers.get("access-control-allow-origin"), null, "the OpenStreetMap door stays same-origin");

// Edge caching (7 Dec): dated release files and versioned voice files are kept; manifests and anything with a query
// string are not; cf-cache-status is passed on so a deploy can be checked.
r = await hosted(req("/hosted/osm/2026-11-29/scotland/landuse.fgb", { headers: { range: "bytes=0-12943" } }), fake);
assert.deepEqual(seen.init.cf, { cacheEverything: true, cacheTtl: 2592000 }, "a dated release file is kept");
assert.equal(seen.init.headers.get("range"), "bytes=0-12943", "the range still goes up");
for (const p of ["/hosted/osm/uk.json", "/hosted/osm/nl.json", "/hosted/osm/2026-11-29/scotland/landuse.fgb?x=1", "/hosted/osm/latest/uk/landuse.fgb"]) {
  await hosted(req(p), fake);
  assert.equal(seen.init.cf, undefined, `${p} is not kept`);
}
// Pins (invariant 15, phase 3): a release's own manifest and a hosted copy's dated snapshot never change, so are kept;
// the snapshots come through the same door, from the same bucket.
for (const p of ["/hosted/osm/uk/2026-12-09.json", "/hosted/files/nl-nnn-national/2026-12-07/index.json", "/hosted/files/nl-nnn-national/2026-12-07/22_205.json.gz"]) {
  await hosted(req(p), fake);
  assert.deepEqual(seen.init.cf, { cacheEverything: true, cacheTtl: 2592000 }, `${p} is kept`);
  assert.equal(seen.url, `https://data.asktobler.com/${p.slice("/hosted/".length)}`, p);
}
for (const p of ["/hosted/files/nl-nnn-national/index.json", "/hosted/files/nl-nnn-national/latest/index.json"]) {
  await hosted(req(p), fake);
  assert.equal(seen.init.cf, undefined, `${p} is not kept`);
}
r = await hosted(req("/hosted/osm/2026-11-29/scotland/landuse.fgb"), async () => new Response("x", { headers: { "cf-cache-status": "HIT" } }));
assert.equal(r.headers.get("cf-cache-status"), "HIT");

// A part-file request is never answered with the whole file (F138, 24 Dec). Cloudflare, asked to keep a file, drops the
// Range from its first request; for a file too big to keep the first asker then got all of it.
{
  const big = "/hosted/osm/2026-12-15/us/new-york/buildings.fgb", asks = [];
  let dropped = 0;
  const whole = () => { const b = new ReadableStream({ cancel() { dropped++; } }); return new Response(b, { status: 200, headers: { "content-length": "1429000000" } }); };
  const cloudflare = async (url, init) => { asks.push(init); return init.cf ? whole() : new Response("part", { status: 206, headers: { "content-range": "bytes 0-3/1429000000", "content-length": "4" } }); };
  r = await hosted(req(big, { headers: { range: "bytes=0-3" } }), cloudflare);
  assert.equal(r.status, 206, "the first ask of a file too big to keep still gets its part");
  assert.equal(await r.text(), "part");
  assert.equal(asks.length, 2); assert.ok(asks[0].cf && !asks[1].cf, "asked again without keeping"); assert.equal(asks[1].headers.get("range"), "bytes=0-3");
  assert.equal(dropped, 1, "the whole file's body is cancelled, not read");
  asks.length = 0;
  r = await hosted(req(big, { headers: { range: "bytes=4-7" } }), cloudflare);
  assert.equal(asks.length, 1); assert.equal(asks[0].cf, undefined, "a file seen to be too big isn't asked to be kept again");
  // Its length alone teaches it too (the reader's HEAD comes first), so the first part-file ask goes straight through.
  const big2 = "/hosted/osm/2026-12-15/us/texas/buildings.fgb"; asks.length = 0;
  await hosted(req(big2, { method: "HEAD" }), async (url, init) => { asks.push(init); return new Response(null, { headers: { "content-length": "2048000000" } }); });
  await hosted(req(big2, { headers: { range: "bytes=0-3" } }), cloudflare);
  assert.ok(asks[0].cf && !asks[1].cf && asks.length === 2, "after a HEAD said how big it is, one ask, not kept");
  // A file Cloudflare can hold is kept as before, and a whole-file ask still gets the whole file.
  asks.length = 0; await hosted(req("/hosted/osm/2026-12-15/us/vermont/buildings.fgb", { headers: { range: "bytes=0-3" } }), cloudflare);
  assert.equal(asks.length, 2, "(the stand-in sends the whole file whenever asked to keep)");
  r = await hosted(req("/hosted/osm/2026-11-29/scotland/landuse.fgb"), async () => new Response("all of it"));
  assert.equal(r.status, 200); assert.equal(await r.text(), "all of it");
  // If the bucket itself sends the whole file for a part, that's an error, never the file.
  dropped = 0; r = await hosted(req("/hosted/osm/2026-12-15/us/ohio/buildings.fgb", { headers: { range: "bytes=0-3" } }), async () => whole());
  assert.equal(r.status, 502); assert.equal(dropped, 2); assert.match(await r.text(), /whole file for a part/);
  r = await hosted(req("/hosted/osm/uk.json", { headers: { range: "bytes=0-3" } }), async () => whole());
  assert.equal(r.status, 502, "a file that's never kept: the same");
  // If-Range is the one case where a whole file is the right answer to a Range (the file changed): passed on.
  r = await hosted(req("/hosted/osm/uk.json", { headers: { range: "bytes=0-3", "if-range": '"abc"' } }), async () => new Response("new file"));
  assert.equal(r.status, 200);
}

for (const bad of ["/hosted/", "/hosted/other/x.json", "/hosted/osm/../secret", "/hosted/osm/%2e%2e/x", "/hosted/osm/a b"]) {
  seen = null;
  r = await hosted(req(bad), fake);
  assert.equal(r.status, 404, bad);
  assert.equal(seen, null, `${bad} must not reach upstream`);
}
r = await hosted(req("/hosted/osm/uk.json", { method: "POST", body: "x" }), fake);
assert.equal(r.status, 405);
r = await hosted(req("/hosted/osm/uk.json", { method: "HEAD" }), fake);
assert.equal(await r.text(), "");
r = await hosted(req("/hosted/osm/uk.json"), async () => { throw new Error("down"); });
assert.equal(r.status, 502);

// Stored runs (B5): /runs takes a run's share code and nothing else; /runs/<id> gives it back.
const bucket = new Map();
const R2 = { put: async (k, v, o) => { bucket.set(k, { v, o }); }, get: async (k) => (bucket.has(k) ? { body: bucket.get(k).v } : null) };
let allowed = true;
const env = { RUNS: R2, RUN_WRITES: { limit: async ({ key }) => { assert.ok(key); return { success: allowed }; } }, ASSETS: { fetch: async () => new Response("asset") } };
const post = (body, headers = {}) => new Request("https://asktobler.com/runs", { method: "POST", body, headers: { origin: "https://asktobler.com", ...headers } });
const code = await encodeRun({ type: "FeatureCollection", tobler_run: { schema: "tobler-run/1", id: "run-1", site: { name: "Area 1" }, flags: [] }, features: [] });

r = await worker.fetch(post(code), env);
assert.equal(r.status, 200);
const { id, kept_days } = await r.json();
assert.equal(id, await runIdOf(code)); assert.equal(kept_days, 90);
assert.equal(bucket.get(`web/${id}`).v, code, "stored as given, under web/");
r = await worker.fetch(new Request(`https://asktobler.com/runs/${id}`), env);
assert.equal(r.status, 200); assert.equal(await r.text(), code);
assert.equal(r.headers.get("cross-origin-resource-policy"), "same-origin");
assert.match(r.headers.get("x-robots-tag"), /noindex/);
r = await worker.fetch(new Request(`https://asktobler.com/runs/${"Z".repeat(22)}`), env);
assert.equal(r.status, 404);
// A dotted path is normalised before it arrives: /runs/../index.html is the static page, never a run.
r = await worker.fetch(new Request("https://asktobler.com/runs/../index.html"), env);
assert.equal(await r.text(), "asset");
r = await worker.fetch(new Request("https://asktobler.com/runs/%2e%2e%2fx"), env); assert.equal(r.status, 404);

// Refused: not a run, a secured run, from another site, too big, wrong method, too many.
for (const body of ["hello", "v1.abc", await encodeRun({ any: "json" })]) { r = await runs(post(body), env); assert.equal(r.status, 400, body.slice(0, 20)); }
r = await runs(post(await encodeRun({ tobler_run: { schema: "tobler-run/1", id: "x", site: { secured: true }, flags: [] } })), env);
assert.equal(r.status, 400); assert.match((await r.json()).error, /secured/);
r = await runs(post(code, { origin: "https://evil.example" }), env); assert.equal(r.status, 403);
r = await runs(post("v1." + "a".repeat(500000), { "content-length": "500003" }), env); assert.equal(r.status, 413);
r = await runs(new Request("https://asktobler.com/runs"), env); assert.equal(r.status, 405);
r = await runs(new Request(`https://asktobler.com/runs/${id}`, { method: "DELETE" }), env); assert.equal(r.status, 405);
allowed = false; r = await runs(post(code), env); assert.equal(r.status, 429); allowed = true;
assert.equal(bucket.size, 1, "nothing else was stored");
// A run stored by tobler-mcp (under mcp/, B6) opens by the same link; web/ is read first.
const mcpId = "M".repeat(22);
bucket.set(`mcp/${mcpId}`, { v: "v1.FROM-MCP" });
r = await runs(new Request(`https://asktobler.com/runs/${mcpId}`), env);
assert.equal(r.status, 200); assert.equal(await r.text(), "v1.FROM-MCP");
bucket.set(`web/${mcpId}`, { v: "v1.FROM-WEB" });
assert.equal(await (await runs(new Request(`https://asktobler.com/runs/${mcpId}`), env)).text(), "v1.FROM-WEB");
// Everything else is still a static file.
assert.equal(await (await worker.fetch(new Request("https://asktobler.com/report"), env)).text(), "asset");

console.log("tobler-web tests pass");

// The bundles (H16, 15 Dec): a page points at its bundle, preloads its chunks, defers MapLibre, keeps in its import
// map only what's still loaded unbundled, and loads nothing from another host; a bare import that isn't vendored
// fails the build (invariant 6).
{
  const { bundledPage, bundle } = await import("./build.mjs");
  const page = `<head>\n<script src="js/vendor/maplibre-gl.js"></script>\n<script type="importmap">\n${JSON.stringify({ imports: { "./js/a.js": "./js/a.js?v=1", "./js/voiceworker.js": "./js/voiceworker.js?v=2", "@turf/turf": "./js/vendor/turf.js?v=3" } })}\n</script>\n</head><body>\n<script type="module" src="js/workspace.js?v=9"></script>\n</body>`;
  const out = bundledPage(page, { entry: "js/app-workspace-X.js", preload: ["js/app-A.js"] }, new Set(["js/a.js", "js/vendor/turf.js"]));
  assert.match(out, /<script type="module" src="js\/app-workspace-X\.js"><\/script>/);
  assert.match(out, /<link rel="preconnect" href="https:\/\/tiles\.versatiles\.org" crossorigin>/, "the workspace connects early to its basemap, VersaTiles");
  assert.match(bundledPage(page, { entry: "js/app-report-X.js", preload: [] }, new Set()), /<link rel="preconnect" href="https:\/\/tiles\.openfreemap\.org" crossorigin>/, "an output page to OpenFreeMap");
  assert.match(out, /<script defer src="js\/vendor\/maplibre-gl\.js"><\/script>\n<link rel="preconnect"[^>]*>\n<link rel="modulepreload" href="js\/app-workspace-X\.js">\n<link rel="modulepreload" href="js\/app-A\.js">/);
  const map = JSON.parse(out.match(/<script type="importmap">\n([\s\S]*?)<\/script>/)[1]).imports;
  assert.deepEqual(Object.keys(map), ["./js/voiceworker.js"], "only unbundled modules stay in the import map");
  assert.throws(() => bundledPage(page.replace("js/vendor/maplibre-gl.js", "https://elsewhere.example/maplibre-gl.js"), { entry: "js/app-w.js", preload: [] }, new Set()), /another host/);

  const { mkdtempSync, writeFileSync: write, mkdirSync: mk, rmSync: rm } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const tmp = mkdtempSync(join(tmpdir(), "bundle-"));
  try {
    mk(join(tmp, "js"), { recursive: true });
    const { PAGES } = await import("../scripts/pages.mjs");
    for (const p of PAGES) write(join(tmp, p.entry), `import { x } from "left-pad"; console.log(x);`);
    await assert.rejects(() => bundle(tmp, join(tmp, "out")), /left-pad isn't vendored/);
  } finally { rm(tmp, { recursive: true, force: true }); }
}
console.log("bundles: ok");

// The front address and the app (2 Jan; worker.js, front).
{
  const { front } = await import("./worker.js");
  const asked = [];
  const ASSETS = { fetch: async (r) => { asked.push(new URL(r.url).pathname); return new Response(`page ${new URL(r.url).pathname}`, { headers: { "content-type": "text/html" } }); } };
  const at = async (path, { cookie, FRONT_PAGE } = {}) => front(new Request(`https://tobler.example${path}`, { headers: cookie ? { cookie } : {} }), { ASSETS, FRONT_PAGE });
  const on = { FRONT_PAGE: "landing" }, isolated = (r) => r.headers.get("cross-origin-embedder-policy") === "credentialless" && r.headers.get("cross-origin-opener-policy") === "same-origin";
  let r = await at("/");
  assert.equal(await r.text(), "page /", "no FRONT_PAGE: the front address is the app, as before"); assert.ok(isolated(r), "and isolated, for the voice");
  r = await at("/app"); assert.equal(await r.text(), "page /", "/app is the app everywhere"); assert.ok(isolated(r));
  r = await at("/", on); assert.equal(await r.text(), "page /about", "someone new gets the landing page"); assert.ok(!isolated(r)); assert.equal(r.headers.get("cache-control"), "no-cache"); assert.match(r.headers.get("vary"), /cookie/);
  r = await at("/?utm_source=linkedin&fbclid=1", on); assert.equal(await r.text(), "page /about", "a link with someone's tracking on it is still someone new");
  r = await at("/", { ...on, cookie: "__Host-tobler_session=abc" }); assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "/app", "signed in: the app"); assert.equal(r.headers.get("cache-control"), "no-store");
  for (const q of ["?place=p1", "?open=x", "?app=1&basemap=openfreemap"]) { r = await at(`/${q}`, on); assert.equal(r.headers.get("location"), `/app${q}`, `a link to the map goes to the app: ${q}`); }
  r = await at("/app?place=p1", { ...on, cookie: "__Host-tobler_session=abc" }); assert.equal(r.status, 200, "/app never redirects");
  const dashes = asked.length; await worker.fetch(new Request("https://tobler.example/"), { ASSETS, ...on }); assert.equal(asked.length, dashes + 1); assert.equal(asked.at(-1), "/about");
  console.log("the front address: new people, signed-in people, map links, and the app at /app");
}
