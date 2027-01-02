// "Use my location" (Rob, 2 Jan 2027, U29), at phone size with a made-up phone position: the button, a good fix, a rough one
// (asked about), a refusal, and what the session log gets. And no button on a desktop.
// Run: node --import ./scripts/route-local.mjs scripts/browser-locate.mjs [chrome path]. ENGINE=webkit for Safari's engine.
import { chromium, webkit } from "playwright-core";
const SHOTS = process.env.SHOTS || "/tmp", wk = process.env.ENGINE === "webkit";
const browser = wk ? await webkit.launch() : await chromium.launch({ executablePath: process.argv[2] || "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const AT = { latitude: 55.97456, longitude: -3.60123 };
async function open({ phone = true, width = 390, accuracy = 12, allow = true } = {}) {
  const ctx = await browser.newContext({ viewport: phone ? { width, height: 844 } : { width: 1280, height: 820 }, hasTouch: phone, isMobile: phone, geolocation: { ...AT, accuracy }, permissions: allow ? ["geolocation"] : [] });
  const page = await ctx.newPage(), logs = [], errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass)/, (r) => r.abort());
  await page.route(/nominatim/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"address":{"town":"Linlithgow"}}' }));
  await page.route(/\/logs$/, (r) => { logs.push(r.request().postData()); return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"ok":true}' }); });
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  return { ctx, page, logs, errors };
}
const LOCATE = '.tools [data-action="locate"]';
const sites = (page) => page.evaluate(() => window.__ws.host.places().map((p) => ({ name: p.name, origin: p.origin, at: p.feature.geometry.coordinates })));

for (const width of [390, 360]) {
  const { ctx, page, logs, errors } = await open({ width });
  await page.tap("#drawbtn");
  const row = await page.evaluate(() => { const t = document.getElementById("tools"), r = t.getBoundingClientRect(); return { over: t.scrollWidth - t.clientWidth, right: Math.max(...[...t.querySelectorAll("button")].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect().right)), edge: r.right, first: [...t.querySelectorAll("button")].find((b) => b.offsetWidth).dataset.action }; });
  check(row.first === "locate" && row.over <= 0 && row.right <= row.edge, `${width} px: first in the tray, and the row fits (${JSON.stringify(row)})`);
  await page.screenshot({ path: `${SHOTS}/locate-tray-${width}.png` });
  const held = await page.evaluate(() => { const t = document.getElementById("tools"), d = t.querySelector('[data-action="delete"]'); d.disabled = false; const o = t.scrollWidth - t.clientWidth, seen = d.offsetWidth > 0; d.disabled = true; return { o, seen }; });
  check(held.o <= 0 && held.seen, `${width} px: with a shape selected, Delete is there and the row still fits`);
  await page.tap(LOCATE);
  await page.waitForFunction(() => window.__ws.host.places()[0]?.name.includes("Linlithgow"), null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  const [s] = await sites(page);
  check(s.origin.method === "device" && s.origin.device.accuracy_m === 12 && Math.abs(s.at[0] - AT.longitude) < 1e-6, `${width} px: one tap makes a point there, with the phone's accuracy`);
  const view = await page.evaluate(() => window.__ws.map.getZoom());
  check(view >= 13, `${width} px: the map goes to it (zoom ${view.toFixed(1)})`);
  check(await page.evaluate(() => document.getElementById("tools").hidden), `${width} px: the tray closes`);
  const card = await page.locator(".shape .origin summary").innerText();
  check(/phone's location, good to about 12 m/.test(card), `${width} px: the card says where it came from ("${card}")`);
  await page.screenshot({ path: `${SHOTS}/locate-made-${width}.png` });
  check(logs.length > 0 && !/55\.97|3\.60|Linlithgow/.test(logs.join()), `${width} px: the session log says it was used, never where (${logs.length} sent)`);
  check(!errors.length, `${width} px: no page errors ${errors.join("; ")}`);
  await ctx.close();
}
{
  const { ctx, page, errors } = await open({ accuracy: 420 });
  await page.tap("#drawbtn"); await page.tap(LOCATE);
  await page.waitForSelector(".locate-card", { timeout: 20000 });
  await page.waitForTimeout(2500);
  check((await sites(page)).length === 0, "a rough fix: nothing made before the answer");
  check(/420 m/.test(await page.locator(".locate-card").innerText()), "it says how rough");
  await page.screenshot({ path: `${SHOTS}/locate-rough.png` });
  await page.locator(".locate-card button", { hasText: "Cancel" }).tap();
  check((await sites(page)).length === 0 && await page.locator(".locate-card").count() === 0, "Cancel makes nothing and takes the question away");
  await page.tap("#drawbtn"); await page.tap(LOCATE);
  await page.waitForSelector(".locate-card", { timeout: 20000 });
  await page.locator(".locate-card button", { hasText: "Use it" }).tap();
  await page.waitForTimeout(500);
  check((await sites(page))[0]?.origin.device.accuracy_m === 420, "\"Use it\" makes the site, at 420 m");
  check(await page.evaluate(() => !window.__ws.map.getSource("sitefile")?._data?.features?.length), "the circle leaves the map");
  check(!errors.length, `no page errors ${errors.join("; ")}`);
  await ctx.close();
}
{
  const { ctx, page } = await open({ allow: false });
  await page.evaluate(() => { navigator.geolocation.watchPosition = (ok, no) => { setTimeout(() => no({ code: 1 }), 50); return 1; }; });
  await page.tap("#drawbtn"); await page.tap(LOCATE);
  const said = page.locator(".msg.note", { hasText: "isn't allowed to see where this phone is" });
  await said.waitFor({ timeout: 15000 }).catch(() => {});
  check(await said.count() === 1 && !(await sites(page)).length, "a refusal says what to do, and nothing is made");
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => { const c = document.getElementById("conversation").getBoundingClientRect(), m = [...document.querySelectorAll(".msg.note")].at(-1).getBoundingClientRect(); return m.top >= c.top - 1 && m.bottom <= c.bottom + 1; }), "and it's in view");
  await page.screenshot({ path: `${SHOTS}/locate-denied.png` });
  await ctx.close();
}
{
  const { ctx, page } = await open({ phone: false });
  await page.click("#drawbtn");
  check(!(await page.locator(LOCATE).isVisible()), "no button on a desktop");
  await ctx.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
