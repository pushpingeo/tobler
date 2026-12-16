// Headless browser check of Tobler's pins (invariant 15, phase 3; claude/hosted-copies-pin-design-2026-12-16.md): in a
// real browser (Chromium; desktop and phone sizes), with every atlas address refused (its MCP Worker, its Pages, its
// current OpenStreetMap manifests), the page's own modules
//   - read a hosted copy from its pinned snapshot through the page's /hosted/files/ door, checking the index and tiles
//     with the browser's Web Crypto and gunzipping them with its DecompressionStream, and say who read it;
//   - refuse a snapshot whose index doesn't match the pin (not checked, never another version);
//   - read OpenStreetMap from a pinned release's own manifest through /hosted/osm/, each file's ETag and size checked
//     by a HEAD before its range reads.
// Recorded files: test/fixtures/tiles/ (scot-green-belt as published 16 Dec) and test/fixtures/osm-copy/. No network.
// Run: node --import ./scripts/route-local.mjs scripts/browser-pins.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const ROOT = new URL("../", import.meta.url);
const TILES = new URL("test/fixtures/tiles/scot-green-belt/2026-12-09/", ROOT);
const OSMDIR = new URL("test/fixtures/osm-copy/", ROOT);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const md5 = (b) => createHash("md5").update(b).digest("hex");
const INDEX_SHA = sha(readFileSync(new URL("index.json", TILES)));
// A release manifest for the recorded copy, as the atlas writes one.
const rel = JSON.parse(readFileSync(new URL("uk.json", OSMDIR)));
for (const r of rel.regions) for (const f of Object.values(r.files)) { const b = readFileSync(new URL(f.path, OSMDIR)); Object.assign(f, { sha256: sha(b), etag: md5(b), size: b.length }); }
const relBytes = Buffer.from(JSON.stringify(rel));
const REL_SHA = sha(relBytes);

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [], atlasAsked = [], heads = [], hosted = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/openfreemap|nominatim|wikidata|overpass/, (r) => r.abort());
  // The atlas's services are off (the design: what's left is storage on Rob's own account): its MCP Worker, its Pages,
  // and the market manifests it moves on, whichever way they're asked.
  await page.route(/atlas-mcp|pushpingeo\.github\.io|\/osm\/(uk|nl|au|us)\.json/, (r) => { atlasAsked.push(r.request().url()); r.abort("connectionrefused"); });
  // The storage, answering from the recorded files: the snapshots (through tobler-web's /hosted/ door on its hosts,
  // straight from data.asktobler.com elsewhere, as here on localhost), and the pinned release with ranges and ETags.
  await page.route(/(localhost:8000\/hosted|data\.asktobler\.com)\/files\//, (r) => {
    const name = r.request().url().split("/2026-12-09/")[1] || "";
    hosted.push(name);
    try { r.fulfill({ status: 200, contentType: name.endsWith(".gz") ? "application/gzip" : "application/json", body: readFileSync(new URL(name, TILES)) }); }
    catch { r.fulfill({ status: 404, body: "not found" }); }
  });
  await page.route(/localhost:8000\/hosted\/osm\/uk\/2026-11-25\.json$/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: relBytes }));
  await page.route(/localhost:8000\/hosted\/osm\/2026-11-25\//, (r) => {
    const req = r.request(), path = new URL(req.url()).pathname.replace(/^\/hosted\/osm\//, "");
    let buf;
    try { buf = readFileSync(new URL(path, OSMDIR)); } catch { return r.fulfill({ status: 404, body: "" }); }
    const etag = `"${md5(buf)}"`;
    if (req.method() === "HEAD") { heads.push(path); return r.fulfill({ status: 200, headers: { etag, "content-length": String(buf.length) }, body: "" }); }
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers().range || "");
    if (!m) return r.fulfill({ status: 200, headers: { etag }, body: buf });
    const a = +m[1], b = Math.min(buf.length - 1, m[2] ? +m[2] : buf.length - 1);
    r.fulfill({ status: 206, headers: { etag, "content-range": `bytes ${a}-${b}/${buf.length}`, "accept-ranges": "bytes" }, body: buf.subarray(a, b + 1) });
  });
  await page.goto("http://localhost:8000/workspace.html", { waitUntil: "domcontentloaded" });
  const out = await page.evaluate(async ({ INDEX_SHA, REL_SHA }) => {
    const nf = await import("/js/nativefeatures.js");
    const { osmSnapshot } = await import("/js/osmsnapshot.js");
    const { osmAnswers } = await import("/js/osmchecks.js");
    const j = (p) => fetch(p).then((r) => r.json());
    const [grids, readableCrs] = await Promise.all([j("/catalogue/grids.json"), j("/catalogue/readable-crs.json")]);
    const copy = { service: { protocol: "geojson", url: "https://pushpingeo.github.io/ai-living-world-atlas/data/f/scot-green-belt/index.json", layer: "", atlas_copy: true }, licence: "Open Government Licence v3.0" };
    const pins = (sha) => ({ read: "pinned", osm: {}, hosted: { gb: { atlas_folder: "scot-green-belt", snapshot: "2026-12-09", index_sha256: sha } } });
    const atlasCalls = [];
    const call = async (tool, a) => { atlasCalls.push(tool); throw new Error("the atlas is off"); };
    const host = (sha) => ({ epsg: async () => { throw new Error("offline"); }, grids, readableCrs, readers: { default: "publisher" }, keptLayers: async () => ({ gb: copy }), pins: pins(sha) });
    const res = {};
    const EDI = [-3.45, 55.85, -3.0, 56.0];
    let t = performance.now();
    try { const r = await nf.fetchLayer(host(INDEX_SHA), call, { id: "gb", bbox: EDI, limit: 500 }, { site: [[-3.2, 55.93]] }); res.ok = { read_by: r.read_by, n: r.features.length, status: r.geodesy?.status, ms: Math.round(performance.now() - t) }; }
    catch (e) { res.ok = { error: String(e.message || e) }; }
    try { const r = await nf.fetchLayer(host("0".repeat(64)), call, { id: "gb", bbox: EDI, limit: 500 }, { site: [[-3.2, 55.93]] }); res.bad = { read_by: r.read_by, n: r.features.length }; }
    catch (e) { res.bad = { error: String(e.message || e) }; }
    // OpenStreetMap from the pinned release (the recorded copy's 2026-11-25), through the page's /hosted/osm/.
    const site = { type: "Polygon", coordinates: [[[-3.0995, 53.302], [-3.096, 53.302], [-3.096, 53.305], [-3.0995, 53.305], [-3.0995, 53.302]]] };
    t = performance.now();
    const got = await osmAnswers({ wants: new Map([["railway", 0.5], ["school", 1], ["water body", 3]]), site: { type: "Feature", properties: {}, geometry: site },
      snapshot: osmSnapshot({ base: `${location.origin}/hosted/osm/`, markets: ["uk"], pins: { uk: { release: "2026-11-25", manifest_sha256: REL_SHA } } }),
      query: async () => { throw new Error("Overpass asked"); }, now: () => "x" });
    res.osm = Object.fromEntries([...got].map(([k, a]) => [k, a.not_checked || `${a.meta.via} ${a.meta.release} ${a.features.map((f) => f.name).join(",")}`]));
    res.osm_ms = Math.round(performance.now() - t);
    return { res, atlasCalls };
  }, { INDEX_SHA, REL_SHA });
  const { res, atlasCalls } = out;
  check(res.ok?.read_by === "Tobler's pinned copy (2026-12-09)" && res.ok.n > 0 && res.ok.status, `${label}: a hosted copy read from its pinned snapshot with the atlas off, hashes checked in the browser (${JSON.stringify(res.ok)})`);
  check(hosted.includes("index.json") && hosted.some((n) => n.endsWith(".json.gz")), `${label}: from the snapshot's folder (${hosted.length} files)`);
  check(/Couldn't read Tobler's pinned copy: the snapshot's index doesn't match the pin/.test(res.bad?.error || ""), `${label}: an index that doesn't match the pin is a failed read, not another version (${JSON.stringify(res.bad).slice(0, 160)})`);
  check(/^copy 2026-11-25 Borderlands Line$/.test(res.osm?.railway || "") && /Barnston Primary/.test(res.osm?.school || "") && /Big Lake/.test(res.osm?.["water body"] || ""), `${label}: OpenStreetMap from the pinned release, as the copy answers (${JSON.stringify(res.osm)}, ${res.osm_ms} ms)`);
  check(heads.length > 0 && heads.every((h) => /\.fgb$/.test(h)), `${label}: each OpenStreetMap file checked by a HEAD before it's read (${heads.length})`);
  check(!atlasCalls.length, `${label}: the atlas's tools not asked (${atlasCalls.join(",")})`);
  check(!atlasAsked.length, `${label}: no atlas address asked (${atlasAsked.slice(0, 3).join(", ")})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
  await page.screenshot({ path: `/tmp/pins-${label}.png` });
  await page.close();
}
await browser.close();
for (const r of results) console.log(r);
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
