// Headless browser check of the zoom after a screen (13 Dec, Rob: a small site in Kimber village was zoomed out to a
// regional view). Fitting to a run's findings goes out no further than the zoom at which the site fills about a
// quarter of the visible map; a big site, whose findings fit within that, is fitted as before. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-sitezoom.mjs [chrome path].
import { chromium } from "playwright-core";
import * as turf from "@turf/turf";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const at = [-1.28, 52.05];
const square = (km) => turf.bboxPolygon(turf.bbox(turf.buffer(turf.point(at), km / 2, { units: "kilometers" })));
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata|nominatim|arcgis)/, (r) => r.abort());
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  for (const [name, km] of [["small site (150 m)", 0.15], ["point site", 0], ["large site (20 km), findings within 2 km", 20]]) {
    const site = km ? square(km) : turf.point(at);
    // The findings' box a screen fits to: the site grown by 5 km.
    const box = turf.bbox(turf.buffer(site, km > 5 ? 2 : 5, { units: "kilometers" })); // a big site's findings close round it
    const r = await page.evaluate(async ({ site, box }) => {
      const m = window.__ws.fns; // the page's own map module, bundled or not
      const map = window.__ws.map;
      m.fitAroundSite(box, site, { maxZoom: 13, instant: true });
      await new Promise((ok) => setTimeout(ok, 100));
      const floor = m.siteFloorZoom(site);
      const plain = map.cameraForBounds(box, { padding: m.fitPadding() }).zoom;
      const b = map.getBounds(), c = site.geometry.type === "Point" ? site.geometry.coordinates : [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      return { z: map.getZoom(), floor, plain, inView: c[0] > b.getWest() && c[0] < b.getEast() && c[1] > b.getSouth() && c[1] < b.getNorth() };
    }, { site, box });
    if (km && km > 5) check(Math.abs(r.z - Math.min(r.plain, 13)) < 0.05, `${label}, ${name}: fitted to its findings as before (zoom ${r.z.toFixed(1)}, plain ${r.plain.toFixed(1)}, floor ${r.floor.toFixed(1)})`);
    else check(r.z >= r.floor - 0.05 && r.z > r.plain + 1 && r.inView, `${label}, ${name}: zoom ${r.z.toFixed(1)}, not out to ${r.plain.toFixed(1)}; the site in view`);
  }
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
