// Headless browser check that the save is the repaint's own last step, under the conditions the site header's paint
// used to hold (H30's second step, 21 Dec; ws/state.js PAINT_ORDER, ws/projects.js saveAfterRepaint). Signed out:
//   1. A site drawn is saved by the repaint that follows it, with nobody calling the save: after a reload the page
//      offers it back ("Pick up where you left off?").
//   2. That offer survives a repaint on the empty page. A save there would be taken as new work and dismiss it
//      (saveSoon → startFresh), and since this step every repaint ends in the save's step, so the step must say no.
//      The page repaints by itself on load (the profile arriving) and is asked twice more here.
//   3. Real new work still dismisses it: a site drawn while the offer stands starts a new project, as before.
//   4. Resume puts the kept site back, and the header names it.
// Desktop and phone. The model and outside services are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-repaint.mjs [chrome path]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const square = (i) => { const x = r6(-3.6 + i * 0.03), y = 55.97; return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [r6(x + 0.01), y], [r6(x + 0.01), r6(y + 0.01)], [x, r6(y + 0.01)], [x, y]]] } }; };

for (const [label, viewport, touch] of [["desktop", { width: 1280, height: 820 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/openfreemap|wikidata|overpass|nominatim|versatiles/, (r) => r.abort());
  await page.route(/tobler-api(?![^/]*\/skills$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  const open = async () => {
    await page.goto("http://localhost:8000/");
    await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  };
  const add = (i, name) => page.evaluate(({ f, name }) => window.__ws.host.addPlace({ feature: f, name, origin: { method: "drawn", confidence: "high", steps: [], at: new Date().toISOString() } }), { f: square(i), name });
  const header = () => page.evaluate(() => (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ")[0]);
  const offer = () => page.evaluate(() => document.querySelector(".resume p")?.textContent || "");
  const projectId = () => page.evaluate(() => localStorage.getItem("tobler.project"));

  // 1. A site, and nothing else: the repaint that follows it saves it.
  await open();
  await page.waitForTimeout(800);
  await add(1, "Alpha");
  await page.waitForFunction(() => (document.querySelector("#sitetree .sw-sub")?.textContent || "").startsWith("Alpha"), null, { timeout: 20000 });
  await page.waitForFunction(() => !!localStorage.getItem("tobler.project"), null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500); // the save waits 700 ms, then writes
  const first = await projectId();
  await open();
  let got = "";
  try { await page.waitForSelector(".resume [data-op='resume']", { timeout: 20000 }); got = await offer(); } catch { /* said below */ }
  check(/Pick up where you left off\? Alpha: 1 site/.test(got), `${label}: a site drawn is saved by the repaint that follows it, and offered back after a reload (${got.slice(0, 60) || "no offer"})`);

  // 2. The offer stands through repaints of the empty page.
  await page.waitForTimeout(1500); // the load's own repaint (the profile arriving) and the save's wait after it
  check(!!(await offer()), `${label}: the offer stands after the load's own repaints`);
  const sites = await page.evaluate(() => window.__ws.places.size + window.__ws.runs.size);
  // The chips' paint rebuilds the skills it offers: count that, to know a repaint really ran.
  await page.evaluate(() => { window.__chipPaints = 0; new MutationObserver(() => { window.__chipPaints++; }).observe(document.querySelector(".chips"), { childList: true }); });
  await page.evaluate(() => { window.__ws.changed("check"); });
  await page.waitForTimeout(100);
  await page.evaluate(() => { window.__ws.changed("check"); window.__ws.changed("check"); });
  await page.waitForTimeout(1500);
  const ran = await page.evaluate(() => window.__chipPaints);
  const skills = await page.evaluate(() => document.querySelectorAll(".chips .chip[data-skill]").length);
  check(sites === 0 && (skills === 0 || ran >= 2), `${label}: the empty page was repainted when asked (${ran} chip repaints, ${skills} skill chips, ${sites} sites or analyses on the page)`);
  check(/Pick up where you left off\? Alpha/.test(await offer()) && (await projectId()) === first, `${label}: "Pick up where you left off?" is still offered after them, and the project is the same (${(await offer()).slice(0, 40) || "gone"})`);
  check(await page.evaluate(() => document.getElementById("sitetree").hidden), `${label}: and the site header stays hidden on the empty page`);
  await page.screenshot({ path: `${SHOTS}/repaint-${label}-1-offer.png` });

  // 3. New work while the offer stands: a new project, and the offer goes (the save's own rule, unchanged).
  await add(2, "Beta");
  try { await page.waitForFunction(() => !document.querySelector(".resume"), null, { timeout: 5000 }); } catch { /* below */ }
  await page.waitForFunction(() => (document.querySelector("#sitetree .sw-sub")?.textContent || "").startsWith("Beta"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const second = await projectId();
  check(!(await offer()) && (await header()) === "Beta" && second && second !== first, `${label}: a site drawn while it's offered starts a new project and the offer goes (offer ${(await offer()) ? "still there" : "gone"}; header ${await header()}; project ${second === first ? "the same" : "new"})`);

  // 4. Both are kept: after a reload the working set (Beta) is offered, and Resume puts it back.
  await open();
  got = "";
  try { await page.waitForSelector(".resume [data-op='resume']", { timeout: 20000 }); got = await offer(); } catch { /* below */ }
  await page.click(".resume [data-op='resume']").catch(() => {});
  await page.waitForFunction(() => (document.querySelector("#sitetree .sw-sub")?.textContent || "").startsWith("Beta"), null, { timeout: 10000 }).catch(() => {});
  check(/Beta: 1 site/.test(got) && (await header()) === "Beta", `${label}: after a reload the new site is offered and Resume puts it back (${got.slice(0, 50) || "no offer"}; header ${await header()})`);
  await page.screenshot({ path: `${SHOTS}/repaint-${label}-2-resumed.png` });
  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
