// Works the figure panel (js/ws/figurepanel.js) as a person would, for browser checks and for trying real figures: opens the
// workspace with real OpenStreetMap lines, gives it a figure, types a place and a scale, clicks a line, places it.
//   launch({ phone, short (a phone with its browser's bars showing), webkit, base }) → { page, errors, close }
//   run(page, { file, place, scale, sheet, bar, click: [x, y] as shares of the picture, turn, page: n, ends, accept, trust, unit }) → what
//   the panel said: onMap (the figure is on the map), sure (without a doubt), placed (there's an outline to use), doubt, line, details
import { chromium, webkit as safari } from "playwright-core";
process.env.TOBLER_PINS_AS_IS = "1";
export async function launch({ phone = false, short = false, webkit = false, base = "http://localhost:8000/" } = {}) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await (webkit ? safari : chromium).launch({ ...(webkit ? {} : { executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), ...(proxy ? { proxy: { server: proxy, bypass: "localhost" } } : {}) });
  const page = await browser.newPage(phone ? { viewport: { width: 390, height: short ? 664 : 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 820 } }), errors = [], sent = [];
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
// A point of the placed figure, clicked on the map itself: far out, the first click goes close and the second one picks.
export async function clickOnMap(page, [fx, fy]) {
  const at = () => page.evaluate(([x, y]) => { const { map } = window.__ws, w = map.getCanvas().getBoundingClientRect(), f = document.querySelector("#figure"), p = map.project(f.whereIs(x, y)); return [w.left + p.x, w.top + p.y]; }, [fx, fy]);
  const still = () => page.waitForFunction(() => !window.__ws.map.isMoving(), null, { timeout: 20000 });
  // A click that would land on the panel or the sheet is a fault, not a miss (26 Dec: on a phone, going close put the line under the panel).
  const onMap = async () => { const p = await at(), c = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, p); if (!/maplibregl-canvas/.test(String(c))) throw new Error(`the line is under something else (${c}) at ${p.map(Math.round)}`); return p; };
  await still(); await press(page, ...(await onMap())); await page.waitForTimeout(400); await still();
  if (/Zoomed in/.test(await text(page, "#figure .fig-line-said"))) { await page.waitForTimeout(300); await press(page, ...(await onMap())); }
}
export const openPanel = async (page) => { await page.evaluate(() => document.querySelector('.tools [data-action="figure"]').click()); await page.locator("#figure").waitFor({ state: "visible" }); };
export async function run(page, { file, buffer, place, scale, sheet, bar, click, turn = 0, page: number = 1, ends = null, shot = null, accept = true, trust = null, unit = null }) {
  await openPanel(page);
  await page.setInputFiles('#figure input[type="file"]', buffer || file);
  const ready = () => page.waitForFunction(() => /to look closer|scale bar/i.test(document.querySelector("#figure .fig-hint").textContent) || !document.querySelector("#figure .fig-form .fig-problem").hidden, null, { timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector("#figure .fig-choose").hidden || !document.querySelector("#figure .fig-body").hidden, null, { timeout: 120000 });
  const long = await page.locator("#figure .fig-choose").isVisible(); // three pages or more: the page is asked for first
  if (long) { await page.fill("#fig-number", String(number)); await page.click('#figure [data-op="page"]'); }
  await ready();
  for (let n = 1; n < number && !long; n++) { await page.click('#figure [data-op="next"]'); await page.waitForFunction((k) => document.querySelector("#figure .fig-page").textContent.startsWith(`Page ${k} `), n + 1); await ready(); }
  for (let n = 0; n < turn; n++) { await page.click('#figure [data-op="turn"]'); await page.waitForTimeout(100); await ready(); }
  await page.fill("#fig-place", place); await page.locator('#figure .fig-found button').first().waitFor({ timeout: /^[-\d., ]+$/.test(place) ? 500 : 8000 }).catch(() => {});
  if (await page.locator("#figure .fig-found button").count()) await page.locator("#figure .fig-found button").first().click();
  if (scale) await page.fill("#fig-scale", String(scale));
  if (sheet) await page.selectOption("#fig-sheet", sheet);
  if (bar) { await page.fill("#fig-bar", bar); await page.waitForTimeout(500); await page.waitForFunction(() => !/Looking/.test(document.querySelector("#figure .fig-bar-said").textContent), null, { timeout: 60000 }); }
  const barSaid = await text(page, "#figure .fig-bar-said");
  if (!ends && /(Click|Tap) one end/.test(barSaid)) return { bar: barSaid, line: "the bar wasn't found, so its two ends are asked for", onMap: false, placed: false }; // the figure's own next step, when the caller has no ends to give
  if (ends && /Couldn't find/.test(barSaid)) for (const e of ends) await clickAt(page, e);
  if (unit) await page.locator("#figure .fig-ask button", { hasText: new RegExp(` ${unit}$`) }).click();
  if (trust) await page.locator("#figure .fig-ask button", { hasText: trust }).click();
  const out = { bar: barSaid, missing: await text(page, "#figure .fig-missing"), onMap: false, placed: false, line: "" };
  if (shot) await page.screenshot({ path: `${shot}-1.png` });
  if (await page.locator('#figure [data-op="place"]').isDisabled()) return out;
  const t = Date.now();
  await page.click('#figure [data-op="place"]');
  await page.waitForFunction(() => document.querySelector("#figure .fig-placed").offsetParent || !document.querySelector("#figure .fig-form .fig-problem").hidden, null, { timeout: 240000 });
  out.seconds = (Date.now() - t) / 1000;
  out.onMap = await page.locator("#figure .fig-placed").isVisible();
  const copied = () => details(page, '#figure [data-op="copy"]');
  if (!out.onMap) return { ...out, said: await text(page, "#figure .fig-form .fig-problem"), details: await copied() };
  out.sure = !(await page.locator("#figure .fig-doubt").isVisible()); out.said = await text(page, "#figure .fig-where"); out.doubt = out.sure ? "" : await text(page, "#figure .fig-doubt .why"); out.check = out.sure ? "" : await text(page, "#figure .fig-check");
  await page.waitForTimeout(1500);
  if (shot) await page.screenshot({ path: `${shot}-2.png` });
  if (!out.sure) { if (!accept) return { ...out, details: await copied() }; await page.click('#figure [data-op="accept"]'); }
  if (!click) return { ...out, details: await copied() };
  await clickOnMap(page, click);
  await page.waitForFunction(() => !/Reading|reading it enlarged|Zoomed in|(Click|Tap) the site/.test(document.querySelector("#figure .fig-line-said").textContent), null, { timeout: 300000 });
  out.line = await text(page, "#figure .fig-line-said"); out.unsure = await page.locator("#figure .fig-line-doubt").isVisible() ? await text(page, "#figure .fig-line-doubt") : "";
  out.placed = await page.locator('#figure [data-op="figure-keep"]').isVisible();
  await page.waitForTimeout(1200);
  if (shot) await page.screenshot({ path: `${shot}-3.png` });
  return { ...out, details: await copied() };
}
async function details(page, button) {
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  await page.click(button); await page.waitForFunction(() => window.__copied);
  return page.evaluate(() => { const t = window.__copied; window.__copied = null; return t; });
}
export const outline = (page) => page.evaluate(() => { const p = window.__ws.host.places().at(-1); return p && { name: p.name, geometry: p.feature.geometry, origin: p.origin, status: p.status }; });
