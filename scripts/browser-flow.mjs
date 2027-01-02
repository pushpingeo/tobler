// Headless browser check that the conversation stays on the site the person last touched (F125, 23 Dec: a site drawn
// inside Edinburgh lost the focus to Edinburgh, because the click that finished it also reached the shape beneath).
// After every step the header, the active card, the working set and the analyst's summary must name one site, the same
// one (scripts/site-in-focus.mjs). Every drawing tool, inside a bigger place, desktop and phone (taps).
// The model and outside services are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-flow.mjs [chrome path]
import { chromium } from "playwright-core";
import { siteInFocus } from "./site-in-focus.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };

// A town-sized place, as the analyst suggests one from words.
const town = (() => { const c = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * 2 * Math.PI; c.push([+(-3.2 + 0.16 * Math.cos(a)).toFixed(5), +(55.93 + 0.09 * Math.sin(a)).toFixed(5)]); } c.push(c[0]); return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [c] } }; })();
const TOOLS = { polygon: [[0, 0], [50, 4], [54, 44], [4, 48], [0, 0]], rectangle: [[0, 0], [50, 44]], circle: [[0, 0], [30, 24]], linestring: [[0, 0], [50, 30], [50, 30]], point: [[0, 0]] };

for (const [label, viewport, touch] of [["desktop", { width: 1280, height: 820 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  for (const [tool, points] of Object.entries(TOOLS)) {
    const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/openfreemap|wikidata|overpass|nominatim|versatiles/, (r) => r.abort());
    await page.route(/tobler-api(?![^/]*\/skills$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
    await page.goto("http://localhost:8000/");
    await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
    await page.waitForTimeout(800);
    await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Edinburgh", origin: { method: "words", words: "Edinburgh", anchor: { name: "Edinburgh" }, confidence: "high", steps: [], at: new Date().toISOString() } }), town);
    await page.waitForTimeout(1500);
    let f = await siteInFocus(page);
    check(f.site === "Edinburgh", `${label}, ${tool}: a suggested place takes the focus everywhere (${JSON.stringify(f.says)})`);

    await page.evaluate(() => document.getElementById("drawbtn").click());
    await page.evaluate((t) => document.querySelector(`.tools [data-mode="${t}"]`).click(), tool);
    await page.waitForTimeout(500);
    // Somewhere on the open map that's inside the town: found, not assumed, as the view fits itself to the town.
    const at = await page.evaluate(() => {
      const map = window.__ws.map, r = map.getCanvas().getBoundingClientRect();
      const free = (x, y) => document.elementFromPoint(x, y) === map.getCanvas() && map.queryRenderedFeatures([x - r.left, y - r.top], { layers: ["aoi-fill"] }).length;
      for (let y = r.top + 20; y < r.bottom - 60; y += 10) for (let x = r.left + 20; x < r.right - 70; x += 10) if (free(x, y) && free(x + 56, y) && free(x + 56, y + 50) && free(x, y + 50)) return { x, y };
      return null;
    });
    if (!at) { check(false, `${label}, ${tool}: nowhere free on the map inside the town to draw`); await ctx.close(); continue; }
    for (const [dx, dy] of points) {
      if (touch) await page.touchscreen.tap(at.x + dx, at.y + dy);
      else { await page.mouse.move(at.x + dx, at.y + dy, { steps: 3 }); await page.mouse.click(at.x + dx, at.y + dy); }
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(900);
    f = await siteInFocus(page);
    const drawn = f.sites.find((n) => n !== "Edinburgh");
    check(f.sites.length === 2, `${label}, ${tool}: the shape became a site (${f.sites.join(", ")})`);
    check(!!drawn && f.site === drawn, `${label}, ${tool}: the site just drawn keeps the focus, though it's inside Edinburgh (${JSON.stringify(f.says)})`);
    await page.screenshot({ path: `${SHOTS}/flow-${label}-${tool}.png` });

    // The next click, with the drawing over, still picks a site from the map.
    const edge = await page.evaluate(({ x, y }) => {
      const map = window.__ws.map, r = map.getCanvas().getBoundingClientRect();
      const only = (a, b) => { if (document.elementFromPoint(a, b) !== map.getCanvas()) return false; const n = map.queryRenderedFeatures([[a - r.left - 6, b - r.top - 6], [a - r.left + 6, b - r.top + 6]], { layers: ["aoi-fill", "aoi-red", "aoi-search", "aoi-pt"] }); const inside = (dx, dy) => map.queryRenderedFeatures([a - r.left + dx, b - r.top + dy], { layers: ["aoi-fill"] }).length; return inside(-12, 0) && inside(12, 0) && inside(0, -12) && inside(0, 12) && new Set(n.map((q) => q.properties.pid)).size === 1 && n[0].properties.label.startsWith("Edinburgh"); };
      for (let b = r.top + 20; b < r.bottom - 20; b += 10) for (let a = r.left + 20; a < r.right - 20; a += 10) if (Math.hypot(a - x, b - y) > 90 && only(a, b)) return { x: a, y: b };
      return null;
    }, at);
    if (edge) {
      if (touch) await page.touchscreen.tap(edge.x, edge.y); else await page.mouse.click(edge.x, edge.y);
      await page.waitForTimeout(700);
      f = await siteInFocus(page);
      check(f.site === "Edinburgh", `${label}, ${tool}: a click on Edinburgh afterwards goes back to it (${JSON.stringify(f.says)})`);
    } else check(false, `${label}, ${tool}: nowhere on Edinburgh alone to click`);
    check(errors.length === 0, `${label}, ${tool}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
    await ctx.close();
  }
}

// ---- conversations (F130, F132, 24 Dec) -----------------------------------------------------------------------------
// The rules of claude/conversation-rules-2026-12-23.md that are built (1, 2, 3 and 6), each as a scripted conversation: the
// model's calls are written here, the page and its tools are real. "Agree" isn't enough: every part of the page can
// agree on the wrong site, so each step names the site it worked on, and the page has to be on that one.
const square = (x, y, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
const use = (name, input) => ({ type: "tool_use", id: `t${Math.random().toString(36).slice(2, 9)}`, name, input });
const reply = (content, stop) => ({ id: "m", type: "message", role: "assistant", stop_reason: stop, content, usage: { input_tokens: 1, output_tokens: 1 } });
const calls = (...uses) => reply(uses, "tool_use"), says = (text) => reply([{ type: "text", text }], "end_turn");

for (const [label, viewport, touch] of [["desktop", { width: 1280, height: 820 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errors = [], queue = [], read = [];
  let hold = null; // a promise the model's next answer waits for, so something can happen mid-turn
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/openfreemap|wikidata|overpass|nominatim|versatiles/, (r) => r.abort());
  await page.route(/tobler-api(?![^/]*\/skills$)/, async (r) => {
    if (!/\/v1\/messages/.test(r.request().url())) return r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    read.push(JSON.stringify(JSON.parse(r.request().postData()).messages));
    if (hold) { const h = hold; hold = null; await h; }
    const next = queue.shift() || says("Done.");
    return next.fail ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":{"message":"down"}}' }) : r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(next) });
  });
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  const add = (name, f, status = "drawn") => page.evaluate(([n, g, st]) => { const p = window.__ws.host.addPlace({ feature: g, name: n, origin: { method: "drawn" }, status: st }); return p.id; }, [name, f, status]);
  const idle = () => page.waitForFunction(() => !document.getElementById("ask").classList.contains("busy"), null, { timeout: 30000 });
  const say = async (text, ...script) => { queue.push(...script); await page.fill("#say", text); await page.press("#say", "Enter"); await page.waitForTimeout(150); };
  const turn = async (text, ...script) => { await say(text, ...script); await idle(); await page.waitForTimeout(500); };
  const names = () => page.evaluate(() => [...window.__ws.places.values()].map((p) => p.name));
  const on = async (site, what) => { const f = await siteInFocus(page); check(f.site === site, `${label}: ${what}: the page is on ${site} (${JSON.stringify(f.says)})`); return f; };
  await add("North field", square(-3.40, 55.96)); await add("South field", square(-3.40, 55.90));
  await page.waitForTimeout(900);
  await on("South field", "two sites, the last one made");

  // Rule 4's half: the map goes to the current site when it's out of sight, and stays put when it isn't.
  const mapAt = () => page.evaluate(() => { const m = window.__ws.map, c = m.getCenter(); return { lat: +c.lat.toFixed(4), z: +m.getZoom().toFixed(2) }; });
  const seen = (name) => page.evaluate((n) => { const m = window.__ws.map, p = [...window.__ws.places.values()].find((q) => q.name === n), r = p.feature.geometry.coordinates[0], at = m.project([(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2]), b = m.getCanvas().getBoundingClientRect(); return document.elementFromPoint(b.left + at.x, b.top + at.y) === m.getCanvas(); }, name);

  // Rule 2: asking about one site in words goes to it, whichever way it was answered.
  await turn("back to the first one", calls(use("show_area", { area: "North field" })));
  await on("North field", "rule 2, the map sent to a site");
  check(/North field \[in focus\]/.test((await page.evaluate(() => window.__ws.summary()))), `${label}: rule 3: the next "it" is told to the analyst as North field`);
  await turn("how big is the south one?", calls(use("work_on_site", { place: "South field" })), says("It's about 70 ha."));
  await page.waitForTimeout(1500);
  await on("South field", "rule 2, answered with nothing else to look up");
  check(await seen("South field"), `${label}: rule 4: the map went to South field, 6 km off, and it can be seen beside the panel (${JSON.stringify(await mapAt())})`);
  await turn("what size is the north one, exactly?", calls(use("measure", { from: "North field" })), says("69 ha."));
  await page.waitForTimeout(1500);
  await on("North field", "rule 2, a tool that works on one site");
  check(await seen("North field"), `${label}: rule 4: the map went back to North field`);
  const still = await mapAt();
  await turn("which is bigger?", calls(use("measure", { from: "North field" }), use("measure", { from: "South field" })), says("Much the same."));
  await on("North field", "rule 2, a question about both changes nothing");
  await turn("how far apart are they?", calls(use("measure", { from: "South field", to: "North field" })), says("6 km."));
  await on("North field", "rule 2, a distance between them changes nothing");
  check(JSON.stringify(await mapAt()) === JSON.stringify(still), `${label}: rule 4: the map stays put while the site doesn't change`);
  await turn("what does greenfield mean?", says("Land that hasn't been built on."));
  await on("North field", "a question about no site changes nothing");
  // An answer that needed no tool (25 Dec; js/currentsite.js siteAfterReply): the page goes to the one site the reply
  // names in a statement. Not for a comparison that gives the other site's size, nor a question that names a site.
  await turn("where's the south one?", says("**South field** is the one drawn further south."));
  await page.waitForTimeout(1500);
  await on("South field", "a reply that names one site, with no tool called");
  check(await seen("South field"), `${label}: the map went to South field for it`);
  const moved = await page.evaluate(() => window.toblerLog.at(-1).events.find((e) => e.current_site));
  check(moved?.by === "reply" && moved.current_site === "South field" && moved.was === "North field", `${label}: the session log says the reply moved it (${JSON.stringify(moved)})`);
  const northHa = await page.evaluate(async () => { const M = await import("./js/measure.js"); return Math.round(M.areaKm2([...window.__ws.places.values()].find((p) => p.name === "North field").feature) * 1000) / 10; });
  await turn("which is bigger?", says(`North field, by a whisker, at ${northHa} ha.`));
  await on("South field", "a comparison that names one site and gives a size that fits the other changes nothing");
  await turn("the top one", says("Do you mean North field?"));
  await on("South field", "a site named only in a question changes nothing");
  await turn("yes, that one", says("North field it is."));
  await on("North field", "and back, by a reply");
  await turn("and the south one?", calls(use("get_place", { place: "South field" })), { fail: true });
  await on("North field", "a turn that failed leaves the page where it was");
  await turn("call the south one Low field", calls(use("edit_place", { place: "South field", rename: "Low field" })), says("Renamed."));
  await on("Low field", "a rename goes to the renamed site");

  // Rule 2: the last touch wins, the person's hand over the running turn.
  let go; hold = new Promise((ok) => { go = ok; });
  await say("how big is Low field?", calls(use("measure", { from: "Low field" })), says("70 ha."));
  await page.evaluate(() => [...window.__ws.places.values()].find((p) => p.name === "North field").card.querySelector(".summary").click());
  go(); await idle(); await page.waitForTimeout(500);
  await on("North field", "a card clicked while Tobler was answering about another site");

  // Rule 6: a removal asked for in words is confirmed by name, and can be undone.
  await turn("get rid of the other one", calls(use("remove_place", { place: "Low field", reason: "asked" })));
  const card = () => page.evaluate(() => { const c = [...document.querySelectorAll(".remove-card")].at(-1); return c && { text: c.querySelector("p")?.textContent, buttons: [...c.querySelectorAll("button")].map((b) => ({ t: b.textContent, h: Math.round(b.getBoundingClientRect().height) })) }; });
  let c = await card();
  check((await names()).length === 2 && /^Delete Low field \(.+, drawn on the map\)\?$/.test(c?.text || "") && c.buttons.map((b) => b.t).join() === "Delete Low field,Keep it", `${label}: rule 6: nothing goes; it asks by name (${JSON.stringify(c)})`);
  await page.screenshot({ path: `${SHOTS}/flow-${label}-remove.png` });
  await on("North field", "rule 6, asking about the other one isn't going to it");
  await page.click('.remove-card [data-op="remove-no"]');
  check((await names()).length === 2 && !(await card()), `${label}: rule 6: Keep it keeps it, and the card goes`);
  await turn("get rid of the other one", calls(use("remove_place", { place: "Low field", reason: "asked" })));
  await turn("no, leave it", calls(use("remove_place", { place: "Low field", reason: "asked" })), says("Kept."));
  check((await names()).length === 2, `${label}: rule 6: a no in words keeps it, whatever the analyst calls`);
  await turn("actually delete Low field", calls(use("remove_place", { place: "Low field", reason: "asked" })));
  const before = read.length;
  await page.click('.remove-card [data-op="remove-yes"]'); await idle(); await page.waitForTimeout(600);
  check((await names()).join() === "North field" && read.length === before, `${label}: rule 6: the card's yes removes it, with no model call`);
  await on("North field", "rule 6, removing another site");
  const undo = await page.evaluate(() => { const b = document.querySelector('.shape.gone [data-op="undo"]'); const r = b?.getBoundingClientRect(), c = document.getElementById("conversation").getBoundingClientRect(); return r && { h: Math.round(r.height), inView: r.top >= c.top && r.bottom <= c.bottom }; });
  check(undo?.h >= (touch ? 32 : 20) && undo.inView, `${label}: rule 6: an Undo is in view beside the reply, without scrolling (${JSON.stringify(undo)})`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/flow-${label}-undo.png` });
  await page.click('.shape.gone [data-op="undo"]'); await page.waitForTimeout(900);
  check((await names()).sort().join() === "Low field,North field", `${label}: rule 6: Undo puts it back, under its name`);
  await on("Low field", "Undo");
  // Asked about once more, to be sure it's the same site to the tools; then the current one goes, on a yes in words.
  await turn("delete it", calls(use("remove_place", { place: "Low field", reason: "asked" })));
  await turn("yes", calls(use("remove_place", { place: "Low field", reason: "asked" })), says("Removed."));
  check((await names()).join() === "North field", `${label}: rule 6: a yes in words removes it`);
  await on("North field", "after the current site goes, the one used before it");
  // The bin does as asking does (U28, 1 Jan): one question, then an Undo where the card was.
  await page.evaluate(() => [...window.__ws.places.values()][0].card.querySelector('[data-op="delete"]').click());
  await page.waitForSelector("#ask-confirm[open]");
  const binSays = await page.evaluate(() => document.getElementById("ask-confirm").innerText);
  await page.screenshot({ path: `${SHOTS}/flow-${label}-bin.png` });
  await page.locator("#ask-confirm .danger").last().click(); await page.waitForTimeout(1200);
  const binned = await page.evaluate(() => { const b = [...document.querySelectorAll(".shape.gone")].find((c) => c.querySelector("h2").textContent === "North field")?.querySelector('[data-op="undo"]'), r = b?.getBoundingClientRect(), c = document.getElementById("conversation").getBoundingClientRect(); return { inView: !!r && r.top >= c.top && r.bottom <= c.bottom, says: b?.closest(".shape").querySelector(".summary").textContent }; });
  check((await names()).length === 0 && /Delete North field\?[\s\S]*You can undo this until you reload the page/.test(binSays) && binned.inView && binned.says === "Deleted.", `${label}: the bin asks, then the site goes with an Undo in view (${JSON.stringify(binned)}; ${binSays.replace(/\n+/g, " ").slice(0, 90)})`);
  await page.evaluate(() => [...document.querySelectorAll(".shape.gone")].find((c) => c.querySelector("h2").textContent === "North field")?.querySelector('[data-op="undo"]')?.click()); await page.waitForTimeout(900);
  check((await names()).join() === "North field", `${label}: and Undo puts it back`);
  // Whose act it was, as the AI reads it: the bin is the person's hand, never "I removed it" (2 Jan, the cold read of v5.3).
  await turn("what just happened?", says("You deleted North field, then put it back."));
  const told = read.at(-1);
  check(told.includes("(I deleted North field.)") && !told.includes("I removed North field"), `${label}: the AI is told the person deleted it, not that it did`);
  check(errors.length === 0, `${label}, conversations: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
