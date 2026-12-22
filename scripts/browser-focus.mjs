// Headless browser check that the page follows the site in focus (F104, 21 Dec; H30's first step: ws/state.js
// setFocus and its one queued repaint). Two open sites, signed out, no analysis: clicking the other site's card makes
// it the active card, and the site header names it and the working set puts it first, without anything else being
// asked to repaint. Before H30 the card went active and the header and the order stayed on the old site.
// Also: a click on the card already in focus changes nothing, and one click repaints the header once.
// Desktop and phone. The model and outside services are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-focus.mjs [chrome path]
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
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  for (const [i, name] of [[1, "Alpha"], [2, "Beta"]]) {
    await page.evaluate(({ f, name }) => window.__ws.host.addPlace({ feature: f, name, origin: { method: "drawn", confidence: "high", steps: [], at: new Date().toISOString() } }), { f: square(i), name });
    await page.waitForFunction((n) => (document.querySelector("#sitetree .sw-sub")?.textContent || "").startsWith(n), name, { timeout: 20000 });
  }
  await page.evaluate(() => { const p = document.getElementById("panel"); p.classList.remove("collapsed"); p.classList.add("tall"); });
  const state = () => page.evaluate(() => {
    const ws = window.__ws, byId = (id) => ws.places.get(id)?.name ?? [...ws.places.values()].find((p) => String(p.id) === String(id))?.name ?? null;
    return {
      header: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ")[0],
      count: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ").at(-1),
      active: [...ws.places.values()].filter((p) => p.card.classList.contains("active")).map((p) => p.name).join(),
      order: (JSON.parse(localStorage.getItem("tobler.working-set") || "[]") || []).map(byId),
    };
  });
  // The header is rebuilt whole on each repaint: count how often, from here on.
  await page.evaluate(() => { window.__headerPaints = 0; new MutationObserver(() => { window.__headerPaints++; }).observe(document.getElementById("sitetree"), { childList: true }); });
  // A real click on the card's own ground (not its name, a button or its fold), as a person would.
  const clickCard = async (name) => {
    const card = page.locator(".shape", { has: page.locator("h2 .name", { hasText: new RegExp(`^${name}$`) }) });
    await card.scrollIntoViewIfNeeded();
    const spot = await card.evaluate((c) => {
      const r = c.getBoundingClientRect();
      // The first point on the card that isn't a control: walk in from the left edge, a few rows down.
      for (let y = 4; y < r.height; y += 6) for (let x = 4; x < r.width; x += 12) {
        const el = document.elementFromPoint(r.left + x, r.top + y);
        if (el && c.contains(el) && !el.closest("button, input, form, a, summary, .name, details")) return { x, y };
      }
      return null;
    });
    if (!spot) throw new Error(`no free ground on ${name}'s card to click`);
    await card.click({ position: spot });
  };

  let s = await state();
  check(s.header === "Beta" && s.count === "2 open" && s.active === "Beta" && s.order[0] === "Beta", `${label}: two open sites, the newest in focus (header "${s.header}", ${s.count}; active ${s.active}; order ${s.order.join(", ")})`);

  const before = await page.evaluate(() => window.__headerPaints);
  await clickCard("Alpha");
  try { await page.waitForFunction(() => (document.querySelector("#sitetree .sw-sub")?.textContent || "").startsWith("Alpha"), null, { timeout: 5000 }); } catch { /* the check below says so */ }
  await page.waitForTimeout(300);
  s = await state();
  const paints = (await page.evaluate(() => window.__headerPaints)) - before;
  check(s.active === "Alpha", `${label}: clicking the other site's card makes it the active card (${s.active})`);
  check(s.header === "Alpha" && s.count === "2 open", `${label}: the site header names it (F104: "${s.header}", ${s.count})`);
  check(s.order.join() === "Alpha,Beta", `${label}: the working set puts it first (F104: ${s.order.join(", ")})`);
  check(paints >= 1 && paints <= 2, `${label}: one click repaints the header once, twice at most with the map's own redraw (${paints})`);
  const chip = await page.evaluate(() => { const r = document.querySelector(".chips"); return { shown: r && !r.hidden }; });
  check(chip.shown, `${label}: the chips are shown for the site in focus`);
  // A chip's request waiting in the box follows the site in focus (low fault 21, 22 Dec); words a person changed stay.
  const box = () => page.evaluate(() => document.getElementById("say").value);
  await page.evaluate(() => document.querySelector(".chips .chip[data-skill='contamination-desk-study']").click());
  const asked = await box();
  await clickCard("Beta"); await page.waitForTimeout(400);
  const moved = await box();
  check(/for Alpha$/.test(asked) && /for Beta$/.test(moved), `${label}: a chip's request waiting in the box names the site now in focus ("${asked}" → "${moved}")`);
  await page.fill("#say", `${moved}, and look at the old tip`);
  await clickCard("Alpha"); await page.waitForTimeout(400);
  check((await box()) === `${moved}, and look at the old tip`, `${label}: words the person added are left alone`);
  await page.fill("#say", "");
  await page.screenshot({ path: `${SHOTS}/focus-${label}-1-other-card.png` });

  // The card already in focus: nothing moves.
  await clickCard("Alpha");
  await page.waitForTimeout(400);
  s = await state();
  check(s.header === "Alpha" && s.active === "Alpha" && s.order.join() === "Alpha,Beta", `${label}: a click on the card already in focus changes nothing (${s.header}; ${s.order.join(", ")})`);

  // And back, so it isn't a one-way street.
  await clickCard("Beta");
  try { await page.waitForFunction(() => (document.querySelector("#sitetree .sw-sub")?.textContent || "").startsWith("Beta"), null, { timeout: 5000 }); } catch { /* below */ }
  s = await state();
  check(s.header === "Beta" && s.active === "Beta" && s.order.join() === "Beta,Alpha", `${label}: and back again (${s.header}; ${s.order.join(", ")})`);
  await page.screenshot({ path: `${SHOTS}/focus-${label}-2-back.png` });
  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
