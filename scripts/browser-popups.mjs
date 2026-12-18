// Headless browser check for finding popups and tables in replies (8 Dec; Rob's East Calder session: the wind farms
// were areas and only a tap exactly on an outline opened anything, and a 15-row table came out as raw pipes).
// A tap inside an area that isn't big opens its popup; with several under the tap, one popup steps through them,
// points first, then lines, then areas from the smallest; a big area's inside opens nothing. A pipe table in a reply
// is drawn as a table, and on a phone it scrolls sideways rather than squeezing. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-popups.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);

const REPLY = [
  "I found 68 wind farm records within 30 km of the site. The 15 nearest are below.",
  "",
  "| Name | Status | Distance |",
  "|---|---|---|",
  "| Camilty | Application | 3.8 km |",
  "| Harburnhead Wind Farm (BGS record) | Listed as wind onshore, status not stated | 6.3 km |",
  "| **Pates Hill** | Installed | 9.3 km |",
  "",
  "Sources: NatureScot.",
].join("\n");

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 780 }]]) {
  const ctx = await browser.newContext({ viewport, ...(label === "phone" ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/^https:\/\/.*tobler-api/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);

  // Where the map shows: right of the conversation panel on a desktop, the top of the screen on a phone.
  const at = await page.evaluate((phone) => {
    const r = window.__ws.map.getCanvas().getBoundingClientRect();
    return { x: r.left + r.width * (phone ? 0.5 : 0.7), y: r.top + r.height * (phone ? 0.22 : 0.4) };
  }, label === "phone");
  // Around that spot: a wind farm (about 1.7 km²), a smaller area inside it, a point, and a big area (over 200 km²)
  // around them all; and a lone big area elsewhere.
  await page.evaluate(({ x, y }) => {
    const ws = window.__ws, m = ws.map;
    m.jumpTo({ center: [-3.508, 55.8175], zoom: 13 });
    const c = m.unproject([x, y]).toArray();
    const sq = (lon, lat, d) => ({ type: "Polygon", coordinates: [[[lon - d, lat - d / 1.8], [lon + d, lat - d / 1.8], [lon + d, lat + d / 1.8], [lon - d, lat + d / 1.8], [lon - d, lat - d / 1.8]]] });
    ws.host.addFindings([
      { id: "T-farm", name: "Camilty", distance_km: 3.81, area_km2: 1.687, geometry: sq(c[0], c[1], 0.012) },
      { id: "T-small", name: "Small parcel", distance_km: 3.9, area_km2: 0.2, geometry: sq(c[0], c[1], 0.004) },
      { id: "T-pt", name: "Turbine 1", distance_km: 3.85, geometry: { type: "Point", coordinates: c } },
      { id: "T-big", name: "Big landscape area", distance_km: 0, area_km2: 900, geometry: sq(c[0], c[1], 0.3) },
    ], { theme: "material-assets", dataset: "wind farm" });
  }, at);
  await page.waitForTimeout(1200);

  const pop = () => page.evaluate(() => {
    const p = document.querySelector(".maplibregl-popup .finding-pop");
    return p ? { name: p.querySelector("b")?.textContent, count: p.querySelector(".pop-count")?.textContent || "" } : null;
  });
  const tap = async (x, y) => { if (label === "phone") await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await page.waitForTimeout(400); };

  // Hovering a finding shows the pointer, after Terra Draw's own handler has run on the same moves (it clears the
  // canvas's cursor in select mode); moving off puts it back (Rob, 18 Dec).
  if (label === "desktop") {
    const cursor = () => page.evaluate(() => getComputedStyle(window.__ws.map.getCanvas()).cursor);
    await page.mouse.move(at.x - 300, at.y + 200); await page.waitForTimeout(150);
    for (const d of [3, 1, 0]) { await page.mouse.move(at.x + d, at.y); await page.waitForTimeout(120); }
    const on = await cursor();
    await page.mouse.move(at.x - 300, at.y + 200); await page.waitForTimeout(150);
    await page.mouse.move(at.x - 301, at.y + 200); await page.waitForTimeout(150);
    const offCursor = await cursor();
    check(on === "pointer" && offCursor !== "pointer", `${label}: the pointer shows over a finding and goes off it (${on} → ${offCursor})`);
  }

  await tap(at.x, at.y);
  const first = await pop();
  // The heading's swatch is the topic's colour, the same as the map key's swatch for that topic.
  const sw = await page.evaluate(async () => {
    const { topicInfo } = await import("/js/findings.js");
    const s = document.querySelector(".maplibregl-popup .finding-pop b .swatch");
    const want = document.createElement("span"); want.style.background = topicInfo("material-assets").colour; document.body.append(want);
    const keySw = [...document.querySelectorAll(".key .swatch")].map((k) => getComputedStyle(k).backgroundColor);
    const r = s && { colour: getComputedStyle(s).backgroundColor, want: getComputedStyle(want).backgroundColor, w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height, radius: getComputedStyle(s).borderRadius, keySw };
    want.remove(); return r;
  });
  check(sw && sw.colour === sw.want && Math.round(sw.w) === 12 && Math.round(sw.h) === 12 && sw.radius === "3px", `${label}: the popup's heading has the topic's 12 px swatch (${JSON.stringify(sw && { colour: sw.colour, want: sw.want, w: sw.w, radius: sw.radius })})`);
  check(!sw?.keySw.length || sw.keySw.includes(sw.colour), `${label}: the swatch matches the map key's for that topic (${sw?.keySw.length} key swatches)`);
  check(first?.name === "Turbine 1" && first.count === "1 of 3 here", `${label}: a tap on a point inside two areas opens one popup, the point first (${JSON.stringify(first)})`);
  await page.screenshot({ path: `${SHOTS}/popups-${label}-stack.png` });
  const seq = [first?.name];
  for (let i = 0; i < 3; i++) { await page.click(".finding-pop .pop-step:last-child"); seq.push((await pop())?.name); }
  check(JSON.stringify(seq) === JSON.stringify(["Turbine 1", "Small parcel", "Camilty", "Turbine 1"]), `${label}: next steps through the areas smallest first, then round again (${seq.join(" → ")})`);
  await page.click(".finding-pop .pop-step:first-child");
  check((await pop())?.name === "Camilty", `${label}: previous steps back round`);

  // Inside the wind farm but off the small parcel and the point: the wind farm alone, no stepping.
  const off = await page.evaluate(({ x, y }) => { const m = window.__ws.map; const c = m.unproject([x, y]); const p = m.project([c.lng + 0.008, c.lat]); return { x: p.x, y: p.y }; }, at);
  const r = await page.evaluate(() => window.__ws.map.getCanvas().getBoundingClientRect().toJSON());
  await page.evaluate(() => document.querySelector(".maplibregl-popup")?.remove());
  await tap(r.left + off.x, r.top + off.y);
  const one = await pop();
  check(one?.name === "Camilty" && one.count === "", `${label}: a tap inside a wind farm's area opens its popup (${JSON.stringify(one)})`);

  // Inside only the big area: nothing (it would get in the way of the site).
  const far = await page.evaluate(({ x, y }) => { const m = window.__ws.map; const c = m.unproject([x, y]); const p = m.project([c.lng - 0.03, c.lat]); return { x: p.x, y: p.y }; }, at);
  await page.evaluate(() => document.querySelector(".maplibregl-popup")?.remove());
  await tap(r.left + far.x, r.top + far.y);
  check((await pop()) === null, `${label}: a tap inside a big area alone opens nothing`);

  // A reply with a table.
  await page.evaluate(async (text) => {
    const { renderText } = await import("/js/ws/chat.js");
    const msg = document.createElement("div");
    msg.className = "msg analyst";
    msg.id = "table-test";
    msg.append(renderText(text));
    document.getElementById("conversation").append(msg);
    msg.scrollIntoView();
  }, REPLY);
  const t = await page.evaluate(() => {
    const m = document.getElementById("table-test"), tb = m.querySelector("table"), w = m.querySelector(".table-wrap");
    return { tables: m.querySelectorAll("table").length, heads: [...(tb?.querySelectorAll("th") || [])].map((e) => e.textContent), rows: tb?.querySelectorAll("tbody tr").length,
      bold: tb?.querySelector("tbody strong")?.textContent, num: tb?.querySelector("tbody td:last-child")?.className, pipes: m.textContent.includes("|---"),
      paras: [...m.querySelectorAll("p")].map((p) => p.textContent.slice(0, 20)), fits: w ? w.getBoundingClientRect().right <= m.getBoundingClientRect().right + 1 : false };
  });
  check(t.tables === 1 && t.rows === 3 && t.heads.join(",") === "Name,Status,Distance" && !t.pipes, `${label}: a pipe table in a reply is drawn as a table (${t.rows} rows, ${t.heads.join(", ")})`);
  check(t.bold === "Pates Hill" && t.num === "num" && t.paras.length === 2, `${label}: bold in a cell, distances right-aligned, the lines around it kept (${JSON.stringify(t.paras)})`);
  check(t.fits, `${label}: the table stays inside the message (it scrolls sideways if it must)`);
  if (label === "phone") await page.evaluate(() => document.querySelector(".sheet, #sheet")?.classList.add("open"));
  await page.locator("#table-test").screenshot({ path: `${SHOTS}/popups-${label}-table.png` });
  check(errors.length === 0, `${label}: no page errors (${errors.join("; ")})`);
  await ctx.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
