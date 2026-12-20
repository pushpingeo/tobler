// Headless browser check of the docs pages (help/, 8 Dec 2026): every docs page loads with no console errors, shows
// the side list with the page it's on marked, and doesn't scroll sideways; on a phone the list is folded and opens;
// a link in the list leads to its page. Screenshots at desktop and phone sizes in /tmp/help/.
// Run: node --import ./scripts/route-local.mjs scripts/browser-help.mjs [chrome path]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { PAGES } from "../help/nav.js";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const OUT = "/tmp/help";
mkdirSync(OUT, { recursive: true });
let failed = 0, passed = 0;
const ok = (cond, what) => { if (cond) { passed++; console.log("ok", what); } else { failed++; console.log("FAIL", what); } };

const browser = await chromium.launch({ executablePath: CHROME });
const sizes = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 } };
const docs = PAGES;
for (const [size, vp] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, deviceScaleFactor: vp.deviceScaleFactor || 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  for (const p of docs) {
    await page.goto(`http://localhost:8000/help/${p.file}`);
    await page.waitForSelector("#docs-nav details");
    if (p.file === "checks.html") await page.waitForSelector("details.check");
    if (p.file === "contamination.html") {
      await page.waitForSelector("#groups table");
      ok((await page.$$eval("#groups tr", (r) => r.length)) === 4 && (await page.$$eval("#decisions li", (r) => r.length)) >= 3, `${size}: the contamination page's lists are read from the profile`);
    }
    ok((await page.textContent("#docs-foot").catch(() => "")).includes("Written with AI"), `${size}: ${p.file} carries the line on how the documentation is made`);
    if (p.file === "developable-area.html") {
      await page.waitForSelector("#rules table");
      const rows = await page.$$eval("#rules tr", (r) => r.length), sourced = await page.$$eval("#sourcedrows tr", (r) => r.length);
      ok(rows > 10 && sourced > 3, `${size}: the developable area's tables are read from the rules (${rows} and ${sourced} rows)`);
      await page.selectOption("#asset", "wind-onshore");
      ok((await page.textContent("#rules")).includes("500 m (first cut)"), `${size}: picking what's planned changes the buffers shown`);
      await page.selectOption("#asset", "solar");
    }
    const current = await page.$eval('#docs-nav a[aria-current="page"]', (a) => a.getAttribute("href")).catch(() => null);
    ok(current === p.file, `${size}: ${p.file} marks itself in the list`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(wide <= 1, `${size}: ${p.file} doesn't scroll sideways (${wide}px)`);
    const open = await page.$eval("#docs-nav details", (d) => d.open);
    ok(open === (size === "desktop"), `${size}: ${p.file}'s list is ${size === "desktop" ? "open" : "folded"}`);
    ok((await page.$eval("h1", (h) => h.getBoundingClientRect().height)) > 0, `${size}: ${p.file} shows its heading`);
    await page.screenshot({ path: `${OUT}/${size}-${p.file.replace(".html", "")}.png`, fullPage: true });
  }
  await page.goto("http://localhost:8000/help/index.html");
  if (size === "phone") await page.click("#docs-nav summary");
  await page.click('#docs-nav a[href="constraints-screen.html"]');
  await page.waitForSelector("h1");
  ok((await page.textContent("h1")).trim() === "Constraints screening", `${size}: the list leads to a page`);
  ok(errors.length === 0, `${size}: no console errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close();
console.log(`browser-help: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
