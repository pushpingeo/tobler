// An opened finding on the run card, and a new site beside an old analysis (U25 and U26, 27 Dec; Rob's picks by card), on a
// real run's record (test/fixtures/runs/). Desktop and phone:
//   1. every feature a finding cites is a row to tap: the map outlines it, and its details or (phone, two or more) the strip
//      show; the strip steps through them and goes when the sheet is raised;
//   2. every source is there with its licence and date, one tap away; a check cited whole lists what's behind it;
//   3. what was cited and not checked, or found nothing, is said in view and never as the other;
//   4. a new site takes the old analysis's findings off the map; choosing the old site brings them back; what a search
//      found stays;
//   5. a site with no analysis has its button, with every other analysis the profile offers behind it; one with has none;
//   6, 7. tapping a site, not only drawing one, makes the map and the line above the buttons about it; the drawing tools
//      close when a shape is finished; a rename reaches that line (U28).
// The basemap, the atlas and the model are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-finding.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome", SHOTS = process.env.SHOTS || "/tmp";
const RUN = readFileSync(new URL("../test/fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8");
const OFFERED = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url), "utf8")).skills_offered.filter((s) => s.id !== "screen");
const results = [];
const check = (ok, what) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const STYLE = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f2" } }] };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [label, phone] of [["desktop", false], ["phone", true]]) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\//, (r) => (/openfreemap\.org\/styles\//.test(r.request().url()) ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(STYLE) }) : /tobler-api[^/]*\/(skills|logs)$/.test(r.request().url()) ? r.fallback() : r.abort()));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw && window.__ws.map.getSource("findings"), null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  // The record as it is, with one finding made to cite two checks that had no answer (js/run/trace.js keeps them so).
  const plan = await page.evaluate(async (text) => {
    const rec = JSON.parse(text), r = rec.tobler_run, ws = window.__ws;
    const nc = r.checks.find((c) => c.state === "not_checked"), none = r.checks.find((c) => c.state === "none");
    const rows = r.flags.find((f) => f.evidence.filter((e) => e.fid && e.traced).length > 1), whole = r.flags.find((f) => f.evidence.some((e) => e.check));
    rows.untraced_refs = [`${nc.id} (the check came back not checked)`, `${none.id} (the check came back none found)`];
    const site = rec.features.find((f) => f.properties.role === "site");
    const p = ws.host.addPlace({ feature: { type: "Feature", properties: {}, geometry: site.geometry }, name: r.site.name, origin: { method: "drawn" }, status: "accepted" });
    r.place_id = p.id;
    await new Promise((d) => setTimeout(d, 50)); // the repaint is a microtask later
    const before = !p.card.querySelector(".analyse").hidden;
    ws.fns.showRun(rec);
    return { old: p.id, before, rows: rows.id, items: rows.evidence.filter((e) => e.fid && e.traced).map((e) => e.name), whole: whole?.id || null, nc: nc.label, none: none.label,
      licences: rows.evidence.map((e) => e.licence).filter(Boolean), dates: rows.evidence.map((e) => String(e.checked).slice(0, 10)) };
  }, RUN);
  await page.waitForTimeout(1800);
  const flag = (id) => page.locator(".run .flag").filter({ has: page.locator(".fid", { hasText: new RegExp(`^${id}$`) }) });
  const open = async (id) => { await flag(id).locator("details").first().evaluate((d) => { d.open = true; d.scrollIntoView({ block: "start" }); }); await page.waitForTimeout(900); };
  const onMap = () => page.evaluate(() => { const src = (id) => window.__ws.map.getSource(id)?._data?.features || []; const all = [...src("findings"), ...src("find-points")]; return { run: all.filter((f) => f.properties.run).length, other: all.filter((f) => !f.properties.run).length, lit: src("hl").length, rings: src("rings").length }; });

  // 1. The rows.
  await open(plan.rows);
  const one = flag(plan.rows), rows = one.locator(".body > .feat-list .feat");
  const names = await rows.locator(".feat-name").allTextContents();
  check(plan.items.every((n) => names.includes(n)) && !(await rows.evaluateAll((bs) => bs.some((b) => b.disabled))), `${label}: every feature the finding cites is a row to tap (${names.length} of ${plan.items.length})`);
  const all = (await onMap()).lit;
  await rows.first().click(); await page.waitForTimeout(1200);
  const after = await onMap(), pop = await page.locator(".finding-pop").count(), strip = page.locator(".steps");
  check(after.lit === 1 && all >= 1, `${label}: a tapped row is the one outlined on the map (${all} before, ${after.lit} after)`);
  check((await rows.first().getAttribute("aria-current")) === "true", `${label}: and its row is lit`);
  if (phone) {
    check(await strip.isVisible() && pop === 0, "phone: the strip shows, and no popup covers the map");
    const said = await strip.locator("b").textContent();
    const box = await strip.boundingBox(), panel = await page.locator("#panel").boundingBox();
    check(box.y > 0 && box.y + box.height <= panel.y && box.x >= 0 && box.x + box.width <= 390, `phone: it sits over the map, clear of the sheet (${Math.round(box.y + box.height)} of ${Math.round(panel.y)})`);
    await strip.locator(".step").last().tap(); await page.waitForTimeout(1000);
    check((await strip.locator("b").textContent()) !== said || names[0] === names[1], "phone: next goes to the next feature");
    check((await rows.nth(1).getAttribute("aria-current")) === "true" && /^.* · 2 of \d+ · /.test(await strip.locator(".step-name span").textContent()), "phone: the list follows, and the strip counts");
    await page.screenshot({ path: `${SHOTS}/finding-strip.png` });
    await strip.locator(".step-name").tap(); await page.waitForTimeout(500);
    check((await page.locator(".finding-pop").count()) === 1, "phone: tapping its name opens the details");
    await page.locator(".handle").tap(); await page.waitForTimeout(500);
    check(!(await strip.isVisible()), "phone: raising the sheet puts the strip away");
  } else check(pop === 1 && (await strip.count()) === 0, "desktop: its details open, and there's no strip");

  // 2. The sources.
  const src = await one.locator(".sources").textContent();
  check(plan.licences.every((l) => src.includes(l)) && plan.dates.every((d) => src.includes(d)), `${label}: every source's licence and date is under the finding`);
  await one.locator(".sources > summary").click(); await page.waitForTimeout(200);
  check(await one.locator(".sources .src").first().isVisible(), `${label}: one tap shows them`);
  // 3. The gaps.
  const gap = await one.locator(".gap-note").allTextContents(), looked = (await one.locator(".looked").allTextContents()).join(" ");
  check(gap.length === 1 && /^Not checked: /.test(gap[0]) && !/none/i.test(gap[0]) && await one.locator(".gap-note").isVisible(), `${label}: cited and not checked is said, in view, and not as none (${gap[0]?.slice(0, 60)})`);
  check(looked.includes(`Also cited. ${plan.none}`) && /none found/.test(looked), `${label}: cited and none found is said apart`);
  await one.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/finding-${label}.png` });
  if (plan.whole) {
    await open(plan.whole);
    const w = flag(plan.whole), b = w.locator(".open-list").first();
    check((await w.locator(".count-line").count()) > 0 && (await b.count()) > 0, `${label}: a check cited whole keeps its line, with what's behind it to open (${await b.textContent().catch(() => "")})`);
    check((await onMap()).lit > 0, `${label}: opening it outlines what's behind the count`);
    if (/^List/.test(await b.textContent())) { await b.click(); check((await w.locator(".open-list + .feat-list .feat").count()) > 1, `${label}: its features are listed`); }
  }
  check((await page.locator(".run .flag").evaluateAll((fs) => fs.filter((f) => /traced to the data/.test(f.textContent)).length)) === 0, `${label}: "traced to the data" is said nowhere`);

  // 4 and 5. A new site.
  check(plan.before && (await page.locator(".shape .analyse:not([hidden])").count()) === 0, `${label}: the site's own button was there until it was analysed`);
  await page.evaluate(() => window.__ws.host.addFindings([{ id: "T-1", name: "Found in a search", distance_km: 1, geometry: { type: "Point", coordinates: window.__ws.map.getCenter().toArray() } }], { theme: "water", dataset: "a search" }));
  await page.waitForTimeout(400);
  const was = await onMap();
  await page.evaluate((id) => {
    const ws = window.__ws, c = ws.places.get(id).feature.geometry, at = JSON.stringify(c).match(/-?\d+\.\d+/g).slice(0, 2).map(Number), d = 0.01, r6 = (v) => Math.round(v * 1e6) / 1e6;
    ws.host.addPlace({ feature: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[at[0] + 0.1, at[1]], [at[0] + 0.1 + d, at[1]], [at[0] + 0.1 + d, at[1] + d], [at[0] + 0.1, at[1] + d], [at[0] + 0.1, at[1]]].map((c) => c.map(r6))] } }, name: "New field", origin: { method: "drawn" }, status: "accepted" });
  }, plan.old);
  await page.waitForTimeout(1200);
  const gone = await onMap();
  check(was.run > 0 && gone.run === 0 && gone.rings === 0 && gone.lit === 0 && gone.other === was.other, `${label}: a new site takes the old analysis's findings off the map, and leaves the search's (${was.run} and ${was.other} before, ${gone.run} and ${gone.other} after)`);
  const card = page.locator(".shape").filter({ hasText: "New field" }), offer = card.locator(".analyse");
  check(await offer.isVisible() && await offer.locator('[data-op="screen"]').isVisible(), `${label}: the new site's card has its button`);
  await offer.locator('[data-op="others"]').click(); await page.waitForTimeout(200);
  const others = await offer.locator(".others button").allTextContents();
  check(OFFERED.every((s) => others.some((t) => t.startsWith(s.label))) && others.length === OFFERED.length, `${label}: every other analysis the profile offers is behind it (${others.join(", ")})`);
  await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/finding-newsite-${label}.png` });
  await page.evaluate((id) => window.__ws.places.get(id).card.querySelector(".summary").click(), plan.old);
  await page.waitForTimeout(1500);
  const back = await onMap();
  check(back.run === was.run && back.other === was.other, `${label}: choosing the old site brings its findings back (${back.run} of ${was.run})`);
  // 6. Only tapped, not drawn: the map, its key and the line above the buttons are still about the one current site (U28).
  const line = () => page.evaluate(() => document.querySelector("#activity .activity-text").textContent);
  await page.evaluate(() => [...window.__ws.places.values()].find((p) => p.name === "New field").card.querySelector(".summary").click());
  await page.waitForTimeout(1200);
  const tapped = await onMap();
  check(tapped.run === 0 && tapped.other === was.other && await page.evaluate(() => window.__ws.currentSite() === "New field"), `${label}: tapping a site with no analysis takes the other's findings off the map (${tapped.run})`);
  await page.evaluate((id) => window.__ws.places.get(id).card.querySelector(".summary").click(), plan.old);
  await page.waitForTimeout(1200);
  check((await onMap()).run === was.run && !/^New field:/.test(await line()), `${label}: back on the first site, its findings are back and the line isn't about the other ("${await line()}")`);
  // 7. A shape finished by hand: the drawing tools close, and the line says the site's name as its card does.
  await page.evaluate(() => { const b = document.getElementById("drawbtn"); if (document.getElementById("tools").hidden) b.click(); document.querySelector('#tools [data-mode="point"]').click(); });
  await page.waitForTimeout(500);
  const spot = phone ? [195, 200] : [800, 300];
  if (phone) await page.touchscreen.tap(...spot); else await page.mouse.click(...spot);
  await page.waitForTimeout(2500);
  const drawn = await page.evaluate(() => ({ made: window.__ws.places.size, tools: !document.getElementById("tools").hidden, lit: document.getElementById("drawbtn").classList.contains("on"), name: window.__ws.currentSite() }));
  check(drawn.made === 3 && !drawn.tools && !drawn.lit, `${label}: the drawing tools close when the shape is finished (${drawn.made} sites, now on ${drawn.name})`);
  await page.evaluate(() => { const ws = window.__ws, p = [...ws.places.values()].at(-1); p.card.querySelector("h2 .name").click(); });
  const nameBox = page.locator(".shape h2 input").last();
  if (await nameBox.count()) { await nameBox.fill("Gate post"); await nameBox.press("Enter"); await page.waitForTimeout(600); }
  check(await page.evaluate(() => window.__ws.currentSite() === "Gate post") && (!(await line()) || /^Gate post:/.test(await line())), `${label}: renamed, the line says the new name ("${(await line()).slice(0, 40)}")`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
process.exit(results.every(Boolean) ? 0 : 1);
