// Headless browser check of Tobler's own publisher reader (invariant 15, phase 2): in a real browser (Chromium, and
// WebKit where it's installed), the page's own modules read a kept layer from a publisher's ArcGIS service and a WFS
// with CORS, the way a run does, take it to WGS 84 by Tobler's pipeline and say who read it; a publisher that sends no
// CORS header can't be read from a page, so the layer is "not checked" and says why: the atlas is never asked instead
// (invariant 15 phase 4, Rob 16 Dec 22:27: no fallback).
// The publishers and the atlas are faked (no network). Desktop and phone sizes.
// Run: node --import ./scripts/route-local.mjs scripts/browser-publisher-read.mjs [chrome path]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const CORS = { "access-control-allow-origin": "*" };
// Historic England's first control point (test/fixtures/control-points/historic-england-listed.json): Leach Pottery.
const PT = [-5.492865423, 50.206922259];
const BNG = [150873, 39942];
const esri = { spatialReference: { wkid: 27700, latestWkid: 27700 }, features: [{ attributes: { ListEntry: 1, Name: "A listed building" }, geometry: { x: BNG[0], y: BNG[1] } }] };
const wfsAnswer = { type: "FeatureCollection", features: [{ type: "Feature", properties: { n: "a site" }, geometry: { type: "Point", coordinates: BNG } }], crs: { type: "name", properties: { name: "EPSG:27700" } } };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [], asked = [], atlasAsked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/openfreemap|nominatim|wikidata|overpass/, (r) => r.abort());
  await page.route(/publisher-a\.test\//, (r) => { asked.push(r.request().url()); const u = r.request().url(); r.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(/\?f=json$/.test(u) ? { sourceSpatialReference: { wkid: 27700, latestWkid: 27700 } } : esri) }); });
  await page.route(/publisher-wfs\.test\//, (r) => { asked.push(r.request().url()); r.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(wfsAnswer) }); });
  // A publisher with no CORS header: the browser refuses to hand the answer to the page, which sees a failed fetch
  // ("Failed to fetch"); a fulfilled route skips the CORS check, so the refusal is played as a failed request.
  await page.route(/publisher-nocors\.test\//, (r) => { asked.push(r.request().url()); r.abort("failed"); });
  await page.goto("http://localhost:8000/workspace.html", { waitUntil: "domcontentloaded" });
  const out = await page.evaluate(async ({ PT }) => {
    const nf = await import("/js/nativefeatures.js");
    const j = (p) => fetch(p).then((r) => r.json());
    const [grids, readableCrs, readers] = await Promise.all([j("/catalogue/grids.json"), j("/catalogue/readable-crs.json"), j("/catalogue/readers.json")]);
    const kept = {
      a: { service: { protocol: "arcgis-featureserver", url: "https://publisher-a.test/arcgis/rest/services/x/FeatureServer/0", layer: "" }, stored_crs: 27700, taken: "2026-12-16" },
      w: { service: { protocol: "wfs", url: "https://publisher-wfs.test/wfs", layer: "ns:Sites", format: "application/json" }, stored_crs: 27700, taken: "2026-12-16" },
      n: { service: { protocol: "arcgis-featureserver", url: "https://publisher-nocors.test/arcgis/rest/services/x/FeatureServer/0", layer: "" }, stored_crs: 27700, taken: "2026-12-16" },
    };
    const atlasCalls = [];
    const call = async (tool, a) => { atlasCalls.push({ tool, id: a.id }); return { native: false, native_reason: "test", features: [{ type: "Feature", properties: { from: "atlas" }, geometry: { type: "Point", coordinates: PT } }] }; };
    const host = { epsg: async () => { throw new Error("offline"); }, grids, readableCrs, readers: { ...readers, default: "publisher" }, keptLayers: async () => kept };
    const box = [PT[0] - 0.05, PT[1] - 0.05, PT[0] + 0.05, PT[1] + 0.05];
    const res = {};
    for (const id of ["a", "w", "n"]) {
      const t = performance.now();
      try { const r = await nf.fetchLayer(host, call, { id, bbox: box, limit: 100 }, { site: [PT] }); res[id] = { read_by: r.read_by, status: r.geodesy?.status, n: r.features.length, at: r.features[0]?.geometry?.coordinates, ms: Math.round(performance.now() - t) }; }
      catch (e) { res[id] = { error: String(e.message || e) }; }
    }
    return { res, atlasCalls };
  }, { PT });
  const { res, atlasCalls } = out;
  const near = (c) => c && Math.abs(c[0] - PT[0]) < 0.01 && Math.abs(c[1] - PT[1]) < 0.01;
  check(res.a?.read_by === "publisher" && res.a.status === "transformed by Tobler" && near(res.a.at), `${label}: an ArcGIS layer read from its publisher in the page, in BNG, taken to WGS 84 by Tobler (${JSON.stringify(res.a)})`);
  check(res.w?.read_by === "publisher" && res.w.status === "transformed by Tobler" && near(res.w.at), `${label}: a WFS read from its publisher in the page, natively (${JSON.stringify(res.w)})`);
  check(res.n?.error && /Failed to fetch|Load failed|NetworkError|didn't answer/i.test(res.n.error) && !res.n.read_by, `${label}: a publisher with no CORS header: not checked, with the reason, and not read through the atlas (${JSON.stringify(res.n)})`);
  check(!atlasCalls.length, `${label}: the atlas never asked for a kept layer (${JSON.stringify(atlasCalls)})`);
  check(asked.some((u) => /outSR=27700&f=json/.test(u)) && asked.some((u) => /version=1\.1\.0&bbox=.*CRS84$/.test(u)), `${label}: the requests a run makes (ArcGIS natively with outSR, WFS with a CRS84 box)`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
  await page.screenshot({ path: `/tmp/publisher-read-${label}.png` });
  await page.close();
}
await browser.close();
for (const r of results) console.log(r);
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
