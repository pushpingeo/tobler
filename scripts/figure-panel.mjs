// Works the figure panel (js/ws/figurepanel.js) as a person would, for browser checks and for trying real figures: opens the
// workspace with real OpenStreetMap lines, gives it a figure, types a place and a scale, clicks a line, places it.
//   launch({ phone, webkit, base }) → { page, errors, close }
//   run(page, { file, place, scale, sheet, bar, click: [x, y] as shares of the picture, turn, page: n, ends }) → what the panel said
import { chromium, webkit as safari } from "playwright-core";
process.env.TOBLER_PINS_AS_IS = "1";
export async function launch({ phone = false, webkit = false, base = "http://localhost:8000/" } = {}) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await (webkit ? safari : chromium).launch({ ...(webkit ? {} : { executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), ...(proxy ? { proxy: { server: proxy, bypass: "localhost" } } : {}) });
  const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 820 } }), errors = [], sent = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (r.method() !== "GET" && r.method() !== "HEAD") sent.push({ url: r.url(), body: r.postData() || "" }); });
  await page.goto(base);
  await page.waitForFunction(() => window.__ws?.draw && !document.querySelector('.tools [data-action="figure"]').hidden, null, { timeout: 90000 });
  return { page, errors, sent, close: () => browser.close() };
}
const text = (page, s) => page.locator(s).first().textContent();
const press = async (page, x, y) => (await page.evaluate(() => matchMedia("(pointer: coarse)").matches) ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
// Click a point of the figure, given as shares of its width and height: once to go close if it isn't, then exactly.
export async function clickAt(page, [fx, fy]) {
  const at = () => page.evaluate(([x, y]) => { const b = document.querySelector("#figure canvas").getBoundingClientRect(), v = document.querySelector("#figure .fig-view").getBoundingClientRect(), p = [b.left + x * b.width, b.top + y * b.height]; return { p, close: !document.querySelector('#figure [data-op="whole"]').hidden, seen: p[0] > v.left && p[0] < v.right && p[1] > v.top && p[1] < v.bottom }; }, [fx, fy]);
  await page.locator("#figure .fig-view").scrollIntoViewIfNeeded();
  let a = await at();
  if (!a.close) { await press(page, ...a.p); await page.waitForTimeout(150); a = await at(); }
  if (!a.seen) throw new Error("the point isn't in view after going close");
  if (a.close) await press(page, ...a.p);
}
export async function run(page, { file, buffer, place, scale, sheet, bar, click, turn = 0, page: number = 1, ends = null, shot = null }) {
  await page.evaluate(() => document.querySelector('.tools [data-action="figure"]').click());
  await page.locator("#figure").waitFor({ state: "visible" });
  await page.setInputFiles('#figure input[type="file"]', buffer || file);
  const ready = () => page.waitForFunction(() => /line to go close|scale bar|click the line itself/i.test(document.querySelector("#figure .fig-hint").textContent) || !document.querySelector("#figure .fig-problem").hidden, null, { timeout: 120000 });
  await ready();
  for (let n = 1; n < number; n++) { await page.click('#figure [data-op="next"]'); await page.waitForFunction((k) => document.querySelector("#figure .fig-page").textContent.startsWith(`Page ${k} `), n + 1); await ready(); }
  for (let n = 0; n < turn; n++) { await page.click('#figure [data-op="turn"]'); await page.waitForTimeout(100); await ready(); }
  await page.fill("#fig-place", place); await page.locator('#figure .fig-found button').first().waitFor({ timeout: /^[-\d., ]+$/.test(place) ? 500 : 8000 }).catch(() => {});
  if (await page.locator("#figure .fig-found button").count()) await page.locator("#figure .fig-found button").first().click();
  if (scale) await page.fill("#fig-scale", String(scale));
  if (sheet) await page.selectOption("#fig-sheet", sheet);
  if (bar) { await page.fill("#fig-bar", bar); await page.waitForTimeout(500); await page.waitForFunction(() => !/Looking/.test(document.querySelector("#figure .fig-bar-said").textContent), null, { timeout: 60000 }); }
  const barSaid = await text(page, "#figure .fig-bar-said");
  if (!ends && /Click one end/.test(barSaid)) return { bar: barSaid, line: "the bar wasn't found, so its two ends are asked for", placed: false }; // the figure's own next step, when the caller has no ends to give
  if (ends && /Couldn't find/.test(barSaid)) for (const e of ends) await clickAt(page, e);
  if (shot) await page.screenshot({ path: `${shot}-1.png` });
  await clickAt(page, click);
  await page.waitForFunction(() => !/Reading|Click anywhere/.test(document.querySelector("#figure .fig-line-said").textContent), null, { timeout: 120000 });
  const out = { bar: barSaid, line: await text(page, "#figure .fig-line-said"), missing: await text(page, "#figure .fig-missing") };
  if (shot) await page.screenshot({ path: `${shot}-2.png` });
  if (await page.locator('#figure [data-op="place"]').isDisabled()) return { ...out, placed: false, details: await details(page, '#figure [data-op="copy"]') };
  const t = Date.now();
  await page.click('#figure [data-op="place"]');
  await page.waitForFunction(() => document.querySelector(".figure-result") || !document.querySelector("#figure .fig-form .fig-problem").hidden, null, { timeout: 240000 });
  out.seconds = (Date.now() - t) / 1000;
  out.placed = (await page.locator(".figure-result").count()) > 0;
  out.said = out.placed ? await page.locator(".figure-result").innerText() : await text(page, "#figure .fig-form .fig-problem");
  await page.waitForTimeout(1500);
  if (shot) await page.screenshot({ path: `${shot}-3.png` });
  out.details = await details(page, out.placed ? '[data-op="figure-copy"]' : '#figure [data-op="copy"]');
  return out;
}
async function details(page, button) {
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  await page.click(button); await page.waitForFunction(() => window.__copied);
  return page.evaluate(() => { const t = window.__copied; window.__copied = null; return t; });
}
export const outline = (page) => page.evaluate(() => { const p = window.__ws.host.places().at(-1); return p && { name: p.name, geometry: p.feature.geometry, origin: p.origin, status: p.status }; });
