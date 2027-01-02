// Headless browser check of the workspace's basemap (U18, 19 Dec): VersaTiles by default (since 19 Dec, Rob);
// OpenFreeMap with ?basemap=openfreemap or the Settings choice (saved, applies on the next load); VersaTiles failing
// falls back to OpenFreeMap quietly; both failing gives the plain outline map, said once. Styles are faked (a background and an attributed
// source), so this proves the page's choice and fallback, not how the tiles look (scripts/measure-load.mjs and the
// side-by-side screenshots do that). Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-basemap.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const OFM = "https://tiles.openfreemap.org/styles/positron";
const VT = "https://tiles.versatiles.org/assets/styles/gray/style.json";
const fake = (colour, credit, bold) => ({ version: 8, glyphs: "https://glyphs.invalid/{fontstack}/{range}.pbf", sources: { s: { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: credit } },
  projection: { type: "globe" }, layers: [{ id: "bg", type: "background", paint: { "background-color": colour } },
    { id: "names", type: "symbol", source: "s", layout: { "text-field": ["get", "name"], "text-font": [bold] } }] });

async function open(viewport, { query = "", saved = null, fail = [] } = {}) {
  const context = await browser.newContext({ viewport, timezoneId: "Europe/London" });
  if (saved) await context.addInitScript((v) => localStorage.setItem("tobler.basemap", v), saved);
  const page = await context.newPage();
  const asked = [], errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\//, (r) => {
    const u = r.request().url();
    if (u === OFM && !fail.includes("ofm")) { asked.push("ofm"); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fake("#f0f0ee", "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors", "Noto Sans Bold")) }); }
    if (u === VT && !fail.includes("vt")) { asked.push("vt"); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fake("#f5f5f5", "© OpenStreetMap contributors · ESA WorldCover 2021 (CC BY 4.0)", "noto_sans_bold")) }); }
    if (u === OFM) asked.push("ofm-failed");
    if (u === VT) asked.push("vt-failed");
    return r.abort();
  });
  await page.goto(`http://localhost:8000/${query}`);
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => {
    const m = window.__ws.map, st = m.getStyle();
    return { bg: st.layers.find((l) => l.id === "bg")?.paint?.["background-color"], land: !!st.layers.find((l) => l.id === "land" || l.id === "borders"),
      projection: m.getProjection?.()?.type || st.projection?.type || "mercator",
      field: JSON.stringify(st.layers.find((l) => l.id === "names")?.layout?.["text-field"] || null),
      ours: [...new Set(st.layers.filter((l) => /-label(-shape)?$|cluster-n$/.test(l.id) && l.source !== "s").map((l) => String(l.layout["text-font"])))].join(),
      credits: document.querySelector(".maplibregl-ctrl-attrib-inner")?.textContent || "",
      notes: [...document.querySelectorAll("#conversation .msg")].map((n) => n.innerText).join(" | ") };
  });
  return { context, page, asked, errors, seen };
}

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  let r = await open(viewport);
  check(r.asked.join() === "vt" && r.seen.bg === "#f5f5f5", `${label}: VersaTiles by default (${r.asked.join()})`);
  check(r.seen.projection !== "globe", `${label}: VersaTiles drawn flat, not as its globe (${r.seen.projection})`);
  check(r.seen.ours === "noto_sans_bold", `${label}: Tobler's own names and figures ask for a font VersaTiles has (${r.seen.ours})`);
  check(/"name_en"/.test(r.seen.field), `${label}: VersaTiles' labels go through the Latin-only expression`);
  check(/ESA WorldCover/.test(r.seen.credits) && /OpenStreetMap/.test(r.seen.credits), `${label}: VersaTiles' credits (OpenStreetMap, ESA WorldCover) on the map: "${r.seen.credits.slice(0, 90)}"`);
  if (label === "phone") await r.page.screenshot({ path: "/tmp/basemap-switch-phone.png" });
  check(!r.errors.length, `${label}: default, no page errors ${r.errors.slice(0, 2).join(" | ")}`);
  await r.context.close();

  r = await open(viewport, { query: "?basemap=openfreemap" });
  check(r.asked.join() === "ofm" && r.seen.bg === "#f0f0ee", `${label}: ?basemap=openfreemap opens on OpenFreeMap alone (${r.asked.join()})`);
  check(r.seen.ours === "Noto Sans Bold", `${label}: and the one OpenFreeMap has (${r.seen.ours})`);
  check(/OpenFreeMap/.test(r.seen.credits), `${label}: OpenFreeMap's credit on the map`);
  check(!r.errors.length, `${label}: openfreemap, no page errors ${r.errors.slice(0, 2).join(" | ")}`);
  await r.context.close();

  // The Settings choice: ticking it saves OpenFreeMap; the next load opens on it.
  r = await open(viewport);
  await r.page.evaluate(() => document.getElementById("gear").click());
  const box = r.page.locator('#settings input[name="openfreemap"]');
  await r.page.click('#settings [data-tab="advanced"]'); // the choice is on Settings' Advanced tab (20 Dec)
  check(!(await box.isChecked()), `${label}: the OpenFreeMap choice starts off`);
  await box.check();
  const savedNow = await r.page.evaluate(() => localStorage.getItem("tobler.basemap"));
  check(savedNow === "openfreemap", `${label}: ticking it saves the choice (${savedNow})`);
  if (label === "desktop") await r.page.screenshot({ path: "/tmp/basemap-settings-desktop.png" });
  await box.uncheck();
  check((await r.page.evaluate(() => localStorage.getItem("tobler.basemap"))) === null, `${label}: unticking forgets it`);
  await r.context.close();
  r = await open(viewport, { saved: "openfreemap" });
  check(r.asked.join() === "ofm", `${label}: saved, the next load opens on OpenFreeMap (${r.asked.join()})`);
  await r.page.evaluate(() => document.getElementById("gear").click());
  check(await r.page.locator('#settings input[name="openfreemap"]').isChecked(), `${label}: Settings shows it on`);
  await r.context.close();
  r = await open(viewport, { query: "?basemap=versatiles", saved: "openfreemap" });
  check(r.asked.join() === "vt", `${label}: ?basemap=versatiles wins over the saved setting (${r.asked.join()})`);
  await r.context.close();
  r = await open(viewport, { saved: "versatiles" });
  check(r.asked.join() === "vt", `${label}: a choice saved during the trial still opens on VersaTiles (${r.asked.join()})`);
  await r.context.close();

  // VersaTiles fails: OpenFreeMap, quietly (the person still has a full basemap).
  r = await open(viewport, { fail: ["vt"] });
  check(r.asked.join() === "vt-failed,ofm" && r.seen.bg === "#f0f0ee", `${label}: VersaTiles failing falls back to OpenFreeMap (${r.asked.join()}; background ${r.seen.bg})`);
  check(!/couldn't be loaded/.test(r.seen.notes), `${label}: and says nothing, as the map is whole`);
  check(!r.errors.length, `${label}: fallback, no page errors ${r.errors.slice(0, 2).join(" | ")}`);
  await r.context.close();

  // Both fail: the plain outline map, said once, as before.
  r = await open(viewport, { fail: ["vt", "ofm"] });
  check(r.seen.land || r.seen.bg === "#dce7ea", `${label}: both failing gives the plain outline map (${r.asked.join()})`);
  check((r.seen.notes.match(/plain outline map/g) || []).length === 1, `${label}: and says so once`);
  await r.context.close();
}

await browser.close();
console.log(results.join("\n"));
const failed = results.filter((l) => l.startsWith("FAIL")).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
