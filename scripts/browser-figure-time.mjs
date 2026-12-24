// figure-time.html, the page that times placing a made-up map figure on a phone (V1 step 4, 24 Dec 2026): at a phone's
// size, it draws the figure, places it, says how far out it was, and gives the times. Reads Tobler's real copy of
// OpenStreetMap, so it needs the network. A screenshot goes to /tmp/tobler-figure-time/.
//   node --import ./scripts/route-local.mjs scripts/browser-figure-time.mjs [plan] [--webkit]
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, webkit } from "playwright-core";
process.env.TOBLER_PINS_AS_IS = "1";
const kind = process.argv.includes("plan") ? "plan" : "wide", safari = process.argv.includes("--webkit"), proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await (safari ? webkit : chromium).launch({ ...(safari ? {} : { executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] }), ...(proxy ? { proxy: { server: proxy, bypass: "localhost" } } : {}) });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:8000/figure-time.html");
await page.click(`#${kind}`);
await page.waitForFunction(() => window.__time || /stopped/.test(document.getElementById("state").textContent), null, { timeout: 300000 });
const said = await page.textContent("#out"), state = await page.textContent("#state");
console.log(state); console.log(said);
mkdirSync("/tmp/tobler-figure-time", { recursive: true });
await page.screenshot({ path: `/tmp/tobler-figure-time/${kind}.png`, fullPage: true });
assert.equal(state, "Done.");
const t = await page.evaluate(() => ({ all: window.__time.all, said: window.__time.said, wide: document.documentElement.scrollWidth }));
const out = Number(/([\d.]+) m out on average/.exec(t.said)?.[1]);
assert.match(t.said, /^accepted/); assert.ok(out < (kind === "wide" ? 5 : 2), `${out} m out`);
assert.ok(t.wide <= 390, "the page is wider than the phone"); assert.deepEqual(errors, []);
// a try that never finished is owned up to
await page.evaluate(() => sessionStorage.setItem("tobler-figure-time", "site plan")); await page.reload();
assert.match(await page.textContent("#state"), /didn't finish/);
console.log(`PASS browser-figure-time (${kind})`);
await browser.close();
