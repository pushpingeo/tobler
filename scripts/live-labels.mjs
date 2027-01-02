// Are Tobler's own names really drawn on the live map? (F192; Rob, 2 Jan 2027.) The browser checks refuse the basemaps, so
// none could see that VersaTiles has no font by the name Tobler asked for: 404, no label, no error, for two weeks. This opens
// a deployed page with nothing faked, on each basemap it can use, puts a site on the map and asks three things: did the font
// server refuse anything, is the site's name drawn, and does every label layer of Tobler's use a font that arrived.
// No model call, nothing saved on Tobler's servers. Nightly in release-watch.yml, for asktobler.com and the preview.
//
//   node scripts/live-labels.mjs https://asktobler.com [https://beta.asktobler.com ...] [--chrome=/usr/bin/google-chrome]
import { chromium } from "playwright-core";

const bases = process.argv.slice(2).filter((a) => /^https?:/.test(a)).map((a) => a.replace(/\/$/, ""));
const chrome = process.argv.find((a) => a.startsWith("--chrome="))?.slice(9) || "/usr/bin/google-chrome";
if (!bases.length) { console.error("Say which page: node scripts/live-labels.mjs https://asktobler.com"); process.exit(2); }
const SITE = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.606, 55.974], [-3.596, 55.974], [-3.596, 55.979], [-3.606, 55.979], [-3.606, 55.974]]] } };
const OURS = ["aoi-label", "find-label", "find-label-shape", "find-cluster-n", "rings-label"];

const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } } : {}) });

async function look(base, basemap) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 } }), refused = [], arrived = new Set();
  try {
    await context.addInitScript(() => { try { localStorage.setItem("tobler.shareSessions", "no"); } catch { /* fine */ } });
    // Fonts are fetched by MapLibre's worker, so they're watched on the context, not the page.
    context.on("response", (r) => {
      const m = /\/([^/]+)\/\d+-\d+\.pbf/.exec(r.url()); if (!m) return;
      if (r.status() >= 400) refused.push(`${r.status()} ${decodeURIComponent(m[1])}`); else for (const f of decodeURIComponent(m[1]).split(",")) arrived.add(f);
    });
    const page = await context.newPage();
    await page.goto(`${base}/?app=1&basemap=${basemap}`, { timeout: 60000 });
    await page.waitForFunction(() => window.__ws?.draw && window.__ws.map?.getLayer("aoi-pt"), null, { timeout: 60000 });
    await page.evaluate((feature) => window.__ws.host.addPlace({ feature, origin: { method: "drawn" } }), SITE);
    const drawn = () => page.evaluate(() => (window.__ws.map.getLayer("aoi-label") ? window.__ws.map.queryRenderedFeatures({ layers: ["aoi-label"] }).map((f) => f.properties.label) : []));
    let names = [];
    for (let i = 0; i < 20 && !names.length; i++) { await page.waitForTimeout(1000); names = await drawn(); }
    const seen = await page.evaluate((ours) => { const m = window.__ws.map; return { glyphs: m.getStyle().glyphs || "", fonts: ours.map((id) => [id, m.getLayer(id) ? [].concat(m.getLayoutProperty(id, "text-font")).join() : null]) }; }, OURS);
    const why = [];
    if (!seen.glyphs) why.push("the basemap didn't load, so there are no fonts to draw with");
    else {
      if (refused.length) why.push(`the font server refused: ${[...new Set(refused)].join("; ")}`);
      if (!names.length) why.push("the site's name isn't drawn");
      for (const [id, font] of seen.fonts) if (!font) why.push(`no ${id} layer`); else if (!arrived.has(font)) why.push(`${id} asks for "${font}", which never arrived`);
    }
    return { ok: !why.length, says: why.join("; ") || `"${names[0]}" drawn in ${[...new Set(seen.fonts.map((f) => f[1]))].join()}` };
  } catch (e) { return { ok: false, says: `couldn't look: ${String(e.message).split("\n")[0]}` }; } finally { await context.close(); }
}

let failed = 0;
for (const base of bases) for (const basemap of ["versatiles", "openfreemap"]) {
  let r = await look(base, basemap);
  if (!r.ok) r = await look(base, basemap); // once more: both basemaps are other people's servers
  if (!r.ok) failed++;
  console.log(`${r.ok ? "PASS" : "FAIL"} ${base}, ${basemap}: ${r.says}`);
}
await browser.close();
process.exit(failed ? 1 : 0);
