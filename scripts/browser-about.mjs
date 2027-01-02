// The landing page and the way into the app (2 Jan; about.html, js/aboutpage.js, js/ws/arrive.js, web/worker.js front).
// Needs a real server with FRONT_PAGE on, as browser-web does: `cd web && npx wrangler dev --env beta --port 8787`, or
// the preview itself.
//   node scripts/browser-about.mjs [base, default http://localhost:8787] [chrome path]
// The model is answered here, so nothing is spent; basemaps are refused.
import { chromium } from "playwright-core";
import { isWebHost } from "../js/config.js";
const BASE = (process.argv[2] && !process.argv[2].startsWith("/") ? process.argv[2] : "http://localhost:8787").replace(/\/$/, "");
const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const accounts = isWebHost(new URL(BASE).hostname); // the page asks who's signed in only on Tobler's own hosts; elsewhere browser-signin covers it
const results = [];
const check = (ok, what) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

for (const [label, opts] of [["desktop", { viewport: { width: 1400, height: 900 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const ctx = await browser.newContext(opts);
  const sent = [], errors = [];
  await ctx.route(/^https:\/\/(tiles\.|[^/]*openfreemap|[^/]*versatiles)/, (r) => r.abort());
  await ctx.route(/tobler-api[^/]*\/(?!skills)/, (r) => { if (r.request().method() === "POST" && /messages/.test(r.request().postData() || "")) sent.push(r.request().postData()); return r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: '{"error":"a check"}' }); });
  await ctx.route(/\/logs$/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const at = () => new URL(page.url()).pathname;

  await page.goto(`${BASE}/`, { waitUntil: "load" });
  check(at() === "/" && /A GIS you can talk to/.test(await page.locator("h1").textContent()), `${label}: someone new gets the landing page at the front address`);
  const look = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter((i) => i.loading !== "lazy" && !i.naturalWidth).map((i) => i.src), font: document.fonts.check('600 40px "Barlow Condensed"') }));
  check(look.over <= 0 && !look.broken.length && look.font, `${label}: nothing runs off the side, the pictures and the heading font load (${look.over}px, ${look.broken.length} broken)`);
  await page.screenshot({ path: `/tmp/about-${label}.png` });
  await page.evaluate(() => document.querySelector(".shot").scrollIntoView()); await page.waitForTimeout(600);
  await page.screenshot({ path: `/tmp/about-${label}-full.png`, fullPage: true });

  // The words go in, once.
  await page.fill("#words", "Linlithgow Palace");
  await Promise.all([page.waitForURL(/\/app$/), page.click("#ask button")]);
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 60000 });
  await page.waitForSelector(".msg.user", { timeout: 30000, state: "attached" });
  check((await page.locator(".msg.user").allTextContents()).join("|") === "Linlithgow Palace" && await page.evaluate(() => localStorage.getItem("tobler.ask")) === null, `${label}: the words typed there are sent in the app, once`);
  check(!/Linlithgow/.test(page.url()), `${label}: and aren't in the address`);
  check(await page.evaluate(() => crossOriginIsolated), `${label}: the app is isolated at /app, for the voice`);
  await page.reload(); await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 60000 }); await page.waitForTimeout(1500);
  check(await page.locator(".msg.user").count() === 0, `${label}: a reload doesn't send them again`);

  // Nothing kept yet, so still the landing page; then a site, and the front address opens the app.
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  check(at() === "/", `${label}: looking round without saving anything, the front address is still the landing page`);
  await page.goto(`${BASE}/app`); await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 60000 });
  await page.evaluate(() => window.__ws.host.addPlace({ feature: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.62, 55.97], [-3.6, 55.97], [-3.6, 55.98], [-3.62, 55.98], [-3.62, 55.97]]] } }, name: "A kept site", origin: { method: "drawn" }, status: "accepted" }));
  await page.waitForFunction(() => localStorage.getItem("tobler.kept") === "yes", null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const seen = []; page.on("framenavigated", (f) => { if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname); });
  await page.goto(`${BASE}/`).catch(() => {}); await page.waitForURL(/\/app$/, { timeout: 15000 });
  const there = await page.waitForFunction(() => window.__ws?.places?.size === 1 || /left off/.test(document.getElementById("conversation")?.textContent || ""), null, { timeout: 60000 }).then(() => true, () => false); // on the page, or offered back
  check(there, `${label}: with a site saved in this browser, the front address opens the app, which has the site (${seen.join(" > ")})`);
  await page.goto(`${BASE}/about`, { waitUntil: "load" });
  check(at() === "/about" && await page.locator("h1").isVisible(), `${label}: /about always shows the landing page`);

  // The example's report.
  await Promise.all([page.waitForURL(/\/report/), page.click("#example")]);
  await page.waitForFunction(() => /Granary Wind Farm/.test(document.querySelector("main")?.textContent || ""), null, { timeout: 60000 }).catch(() => {});
  check(/Granary Wind Farm/.test(await page.locator("main").textContent()), `${label}: the example opens its own report`);

  // Sign in.
  await page.goto(`${BASE}/about`); await Promise.all([page.waitForURL(/\/app/), page.click("nav .in")]);
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 60000 });
  if (accounts) {
  const open = await page.waitForSelector("#signin[open]", { timeout: 15000 }).then(() => true, () => false);
  check(open && await page.evaluate(() => document.activeElement?.id === "account-email" && !location.hash), `${label}: the landing page's Sign in opens the sign-in box at the email`);
  await page.screenshot({ path: `/tmp/about-${label}-signin.png` });
  await page.click("#signin .close"); await page.waitForTimeout(300);
  check(await page.locator("#who-btn").isVisible(), `${label}: the header has Sign in`);
  }
  await page.screenshot({ path: `/tmp/about-${label}-app.png` });
  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await ctx.close();
}
await browser.close();
const bad = results.filter((x) => !x).length;
console.log(bad ? `${bad} FAILED` : `all ${results.length} passed`);
process.exit(bad ? 1 : 0);
