// Headless browser check of the map's credits (5 Dec): opened with a very long credit line, the credits stay clear
// of the panel on a desktop (they used to run under it), wrap or scroll rather than run off, and stay on screen on a
// phone. The long line is put into the control directly, so this proves the layout, not the credit text.
// Run: node --import ./scripts/route-local.mjs scripts/browser-credits.mjs [chrome path] [screenshot folder]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.argv[3] || null;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const LONG = Array.from({ length: 40 }, (_, i) => `Publisher number ${i + 1} (Open Government Licence v3.0)`).join(" · ");

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["narrow desktop", { width: 900, height: 700 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw && document.querySelector(".maplibregl-ctrl-attrib"), null, { timeout: 40000 });
  await page.waitForTimeout(500);
  const r = await page.evaluate((long) => {
    const c = document.querySelector(".maplibregl-ctrl-attrib");
    c.classList.add("maplibregl-compact-show"); c.setAttribute("open", "");
    c.querySelector(".maplibregl-ctrl-attrib-inner").textContent = long;
    const a = c.getBoundingClientRect(), p = document.querySelector(".panel").getBoundingClientRect();
    return { left: a.left, right: a.right, top: a.top, bottom: a.bottom, h: a.height, panelRight: p.right, panelTop: p.top,
      overlap: !(a.left >= p.right || a.right <= p.left || a.top >= p.bottom || a.bottom <= p.top) };
  }, LONG);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/credits-${label.replace(" ", "-")}.png` });
  check(!r.overlap, `${label}: long credits don't overlap the panel (credits ${Math.round(r.left)}–${Math.round(r.right)} px across, ${Math.round(r.top)}–${Math.round(r.bottom)} down; panel ends ${Math.round(r.panelRight)} px across, starts ${Math.round(r.panelTop)} down)`);
  check(r.left >= 0 && r.right <= viewport.width && r.top >= 0 && r.bottom <= viewport.height, `${label}: the credits stay on screen`);
  check(r.h <= viewport.height * 0.3 + 30, `${label}: very long credits are capped in height and scroll (${Math.round(r.h)} px)`);
  check(errors.length === 0, `${label}: no page errors${errors.length ? ` (${errors.join("; ")})` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
if (results.some((l) => l.startsWith("FAIL"))) process.exit(1);
