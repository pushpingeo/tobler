// Headless browser check of the read-only screen view (help/checks.html, configuration step c, 7 Dec 2026): each
// country loads with no console errors, shows its figure (the same one js/configview.js works out in Node), the draft
// banner on NL and AU only, a region pick changes the figure, "only what isn't fully checked" hides answered checks,
// and a check opens to its layer's publisher and licence. Screenshots at desktop and phone sizes in /tmp/checks-view/.
// Run: node --import ./scripts/route-local.mjs scripts/browser-checks-view.mjs [chrome path]
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { countryView } from "../js/configview.js";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const OUT = "/tmp/checks-view";
mkdirSync(OUT, { recursive: true });
const read = (p) => JSON.parse(readFileSync(new URL(`../catalogue/config/${p}.json`, import.meta.url), "utf8"));
const files = Object.fromEntries(["checks", "uk", "world", "eu", "us", "nl", "au"].map((p) => [p, read(p)]));

let failed = 0, passed = 0;
const ok = (cond, what) => { if (cond) { passed++; console.log("ok", what); } else { failed++; console.log("FAIL", what); } };

const browser = await chromium.launch({ executablePath: CHROME });
const sizes = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 } };
for (const [size, vp] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, deviceScaleFactor: vp.deviceScaleFactor || 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  for (const part of ["uk", "nl", "au", "us"]) {
    const v = countryView(files, part);
    await page.goto(`http://localhost:8000/help/checks.html?country=${part}`);
    await page.waitForSelector(".figure", { timeout: 15000 });
    const fig = await page.textContent(".figure");
    ok(fig.startsWith(`${v.coverage.with_layer} of ${v.coverage.applies} checks have a layer`), `${size} ${part}: figure "${fig}"`);
    const draft = await page.$(".draft");
    ok(part === "uk" ? !draft : !!draft, `${size} ${part}: draft banner ${part === "uk" ? "absent" : "shown"}`);
    ok((await page.$$("details.check")).length === v.checks.length + v.sea.length, `${size} ${part}: one row per check (${v.checks.length} + ${v.sea.length} at sea)`);
    await page.screenshot({ path: `${OUT}/${part}-${size}.png`, fullPage: false });

    // A region: the figure is that region's.
    const region = part === "nl" ? "Zuid-Holland" : part === "au" ? "Victoria" : part === "us" ? "California" : "Northern Ireland";
    await page.selectOption("#region", region);
    const rf = await page.textContent(".figure");
    const r = v.coverage.by_region[region];
    ok(rf === `${r.with_layer} of ${r.applies} checks have a layer for a site in ${region}`, `${size} ${part}: ${region} "${rf}"`);

    // Only what isn't fully checked: no row with a "Has a layer" badge.
    await page.check("#gaps");
    const states = await page.$$eval("main > #view > details.check, #view > details.check", (els) => els.map((e) => e.dataset.state));
    const landRows = states.slice(0, states.length - v.sea.length);
    ok(landRows.length > 0 && landRows.every((s) => ["gap", "partly"].includes(s)), `${size} ${part}: gaps-only shows ${landRows.length} rows, none answered`);
    await page.screenshot({ path: `${OUT}/${part}-${size}-${region.replace(/\s/g, "-")}-gaps.png`, fullPage: false });

    // Open the first check with a layer: publisher and licence shown.
    await page.uncheck("#gaps");
    await page.selectOption("#region", "");
    const first = await page.$('details.check[data-state="layer"]');
    await first.click();
    const body = await first.textContent();
    ok(/Publisher|OpenStreetMap/.test(body) && /Licence/.test(body), `${size} ${part}: an opened check shows publisher and licence`);
    await page.screenshot({ path: `${OUT}/${part}-${size}-open.png`, fullPage: false });
  }
  ok(errors.length === 0, `${size}: no console errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  // The flags page links here.
  await page.goto("http://localhost:8000/help/flags.html");
  ok(!!(await page.$('a[href="checks.html"]')), `${size}: help/flags.html links to the view`);
  await ctx.close();
}
await browser.close();
console.log(`browser-checks-view: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
