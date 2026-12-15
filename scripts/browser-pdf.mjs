// Headless browser check of a GeoPDF dropped on the page (13 Dec 2026; js/pdfread.js): pdf.js and pdf-lib load only
// then, from the vendored files, the map's layers come up in the site picker, and nothing errors. The fixture is GDAL's
// own test GeoPDF. Desktop and phone. Run: node --import ./scripts/route-local.mjs scripts/browser-pdf.mjs [chrome path]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const FIX = new URL("../test/fixtures/pdf/adobe_style_geospatial.pdf", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
for (const [label, vp] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [], loaded = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // On the built copy (TOBLER_DIST=1, H16) pdf.js and pdf-lib are bundled chunks (js/app-*.js) loaded on demand, and
  // only pdf.worker.js still comes from js/vendor/ by name; the source page loads all three from js/vendor/.
  let bundled = false;
  page.on("request", (r) => { if (/vendor\/pdf/.test(r.url())) loaded.push(r.url().split("/").pop().split("?")[0]); if (/\/js\/app-/.test(r.url())) bundled = true; });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata|nominatim|photon|tobler-api|epsg)/, (r) => r.abort());
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  check(!loaded.length, `${label}: the PDF libraries aren't loaded with the page`);
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await page.setInputFiles("#site-file", FIX);
  await page.waitForSelector(".filecard .question:not(:empty)", { timeout: 60000 }).catch(() => {});
  const card = await page.evaluate(() => ({ q: document.querySelector(".filecard .question")?.textContent || "", notes: document.querySelector(".filecard .notes")?.textContent || "", layer: document.querySelector("#filepick .fp-name")?.textContent || "", layers: document.querySelectorAll("#filepick .fp-jump option").length }));
  check(/adobe_style_geospatial\.pdf/.test(card.q) && card.layer && card.layers >= 1, `${label}: the file card names the file and the picker shows the map's layers (${card.q.slice(0, 80)}; ${card.layers} layers, showing ${card.layer}; one outline is the site at once)`);
  check(/not official boundaries/.test(card.notes), `${label}: the card says shapes from a plan aren't official boundaries`);
  check(bundled ? loaded.includes("pdf.worker.js") : loaded.includes("pdf.js") && loaded.includes("pdf-lib.js"), `${label}: the libraries came from the vendored files${bundled ? " (bundled; the worker from js/vendor/)" : ""} (${loaded.join(", ")})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 2).join(" | ")}` : ""}`);
  await page.screenshot({ path: `/tmp/browser-pdf-${label}.png` });
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed ? `${failed} failed` : `${results.length} checks passed`);
process.exit(failed ? 1 : 0);
