// Headless browser check for measures on the map (3 Dec; a user asked for a measure tool, Rob: "not cluttering it up
// like a classic GIS"). While an area or line is drawn its size follows the pointer; the place just drawn shows its
// size under its name; a click elsewhere on the map hides it and a click on a place shows that one's; the analyst's
// dimension line is drawn and labelled, and goes with the next click or Escape. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-measure.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);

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
  // Linlithgow, where Web Mercator would make an area look over three times its size.
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-3.6, 55.975], zoom: 15 }));
  await page.waitForTimeout(800);
  // The words are page elements pinned to the map (.measure-tag); the dimension line and its ends are a map source.
  const measures = () => page.evaluate(() => [
    ...[...document.querySelectorAll(".measure-tag")].map((e) => ({ kind: e.classList.contains("tool") ? "dim" : "shape", label: e.textContent })),
    ...(window.__ws.map.getSource("measure")?._data?.features || []).map((f) => ({ kind: f.properties.kind === "dim" ? "dimline" : f.properties.kind, label: "" })),
  ]);
  const labels = () => page.evaluate(() => window.__ws.map.getSource("aoi")._data.features.map((f) => f.properties.label));
  const layers = await page.evaluate(() => ["measure-line", "measure-end"].map((l) => !!window.__ws.map.getLayer(l)));
  check(layers.every(Boolean), `${label}: the dimension line's layers are on the map (${layers})`);

  // Where on the screen to draw: the map's visible part (on a phone the sheet covers the bottom).
  // Desktop: right of the conversation panel, which sits over the map's left side.
  const box = await page.evaluate((fx) => { const r = window.__ws.map.getCanvas().getBoundingClientRect(); return { x: r.left + r.width * fx, y: r.top + r.height * 0.18, w: r.width }; }, label === "phone" ? 0.3 : 0.6);
  const s = label === "phone" ? 0.6 : 1;
  if (label === "phone") await page.evaluate(() => { document.getElementById("tools").hidden = false; });
  else await page.click("#drawbtn");
  await page.click('.tools [data-mode="polygon"]');
  const corners = [[0, 0], [220, 10], [240, 170], [20, 180]].map(([x, y]) => [x * s, y * s]);
  for (const [dx, dy] of corners) { await page.mouse.move(box.x + dx, box.y + dy); await page.mouse.click(box.x + dx, box.y + dy); }
  await page.mouse.move(box.x + 30 * s, box.y + 100 * s);
  await page.waitForTimeout(300);
  const mid = await measures();
  const midShape = mid.find((f) => f.kind === "shape");
  check(!!midShape && /(ha|m²) · perimeter [\d,.]+ (m|km)$/.test(midShape.label), `${label}: while drawing an area, its size and perimeter follow the pointer ("${midShape?.label}")`);
  await page.screenshot({ path: `${SHOTS}/measure-${label}-drawing.png` });
  await page.mouse.click(box.x, box.y); // the first corner again closes it
  await page.waitForFunction(() => window.__ws.places.size === 1, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const done = { m: await measures(), l: await labels() };
  check(done.m.filter((f) => f.kind === "shape").length === 0 && done.l.length === 1 && /\n[\d,.]+ (ha|m²) · perimeter/.test(done.l[0]), `${label}: finished, the size moves under the place's name (${JSON.stringify(done.l)})`);
  await page.screenshot({ path: `${SHOTS}/measure-${label}-done.png` });
  // A place's name hangs on one point of its own, inside the area (3 Dec, night: a polygon label repeats per map tile,
  // so a big site showed its name twice after a zoom).
  const spots = await page.evaluate(() => {
    const ws = window.__ws, pts = ws.map.getSource("aoi-labels")?._data?.features || [], area = ws.map.getSource("aoi")._data.features[0];
    return { n: pts.length, point: pts[0]?.geometry.type, label: pts[0]?.properties.label, inside: !!(pts[0] && area && window.__ws.turf?.booleanPointInPolygon ? window.__ws.turf.booleanPointInPolygon(pts[0].geometry.coordinates, area) : null), at: pts[0]?.geometry.coordinates, ring: area?.geometry.coordinates[0] };
  });
  const inRing = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
  check(spots.n === 1 && spots.point === "Point" && spots.label === done.l[0] && spots.at && inRing(spots.at, spots.ring), `${label}: the place's name sits on one point of its own, inside the area (${spots.n} point, ${spots.point})`);
  // The same numbers as the card, which comes from js/reference.js.
  const card = await page.evaluate(() => { const dts = [...document.querySelectorAll(".shape .facts dt")]; const v = (k) => dts.find((d) => d.textContent === k)?.nextElementSibling?.textContent; return { area: v("Area"), perimeter: v("Perimeter") }; });
  check(!!card.area && !!card.perimeter && done.l[0].includes(card.area), `${label}: the card has the area and the perimeter, and the map's area matches it (${JSON.stringify(card)})`);

  // A click on empty map hides it; a click on the place shows it again.
  const empty = await page.evaluate(() => { const r = window.__ws.map.getCanvas().getBoundingClientRect(); return { x: r.left + r.width * 0.88, y: r.top + r.height * 0.12 }; });
  await page.mouse.click(empty.x, empty.y);
  await page.waitForTimeout(500);
  const hidden = await labels();
  check(!/\n/.test(hidden[0]), `${label}: a click elsewhere on the map hides it ("${hidden[0]}")`);
  await page.mouse.click(box.x + 120 * s, box.y + 90 * s);
  await page.waitForTimeout(500);
  const again = await labels();
  check(/\n[\d,.]+ (ha|m²)/.test(again[0]), `${label}: a click on the place shows it again`);

  // A line: its length while drawn.
  if (label === "phone") await page.evaluate(() => { document.getElementById("tools").hidden = false; });
  if (await page.isHidden("#tools")) await page.click("#drawbtn"); // the tools close with each shape (U28)
  await page.click('.tools [data-mode="linestring"]');
  const lb = { x: box.x + 20 * s, y: box.y + 230 * s };
  await page.mouse.click(lb.x, lb.y);
  await page.mouse.move(lb.x + 150 * s, lb.y + 20 * s);
  await page.waitForTimeout(300);
  const line = (await measures()).find((f) => f.kind === "shape");
  check(!!line && /^[\d,.]+ (m|km)$/.test(line.label), `${label}: while drawing a line, its length follows the pointer ("${line?.label}")`);
  // Halfway along the line (Rob, 3 Dec: it sat at one end), and nowhere near the pointer.
  const half = await page.evaluate(() => {
    const ws = window.__ws, ln = ws.draw.getSnapshot().find((f) => f.geometry.type === "LineString")?.geometry.coordinates;
    const tag = document.querySelector(".measure-tag.live")?.getBoundingClientRect(), r = ws.map.getCanvas().getBoundingClientRect();
    if (!ln || !tag) return null;
    const px = (c) => { const q = ws.map.project(c); return [q.x + r.left, q.y + r.top]; };
    const [a, b] = [px(ln[0]), px(ln.at(-1))], c = [tag.left + tag.width / 2, tag.top + tag.height / 2];
    return { fromMid: Math.hypot(c[0] - (a[0] + b[0]) / 2, c[1] - (a[1] + b[1]) / 2), fromEnd: Math.hypot(c[0] - b[0], c[1] - b[1]), fromStart: Math.hypot(c[0] - a[0], c[1] - a[1]) };
  });
  check(half && half.fromMid < 4 && half.fromEnd > 30 && half.fromStart > 30, `${label}: the line's length sits halfway along it (${JSON.stringify(half && Object.fromEntries(Object.entries(half).map(([k, v]) => [k, Math.round(v)])))} px)`);
  await page.screenshot({ path: `${SHOTS}/measure-${label}-drawline.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // The analyst's dimension line (the measure tool calls this through the host).
  const shown = await page.evaluate(() => window.__ws.host.showMeasureLine([[-3.601, 55.975], [-3.596, 55.977]], "370 m"));
  await page.waitForTimeout(400);
  const dim = await measures();
  check(shown && dim.filter((f) => f.kind === "dimline").length === 1 && dim.filter((f) => f.kind === "end").length === 2 && dim.find((f) => f.kind === "dim")?.label === "370 m", `${label}: the measure tool's line is drawn with its ends and labelled (${JSON.stringify(dim)})`);
  await page.screenshot({ path: `${SHOTS}/measure-${label}-line.png` });
  await page.mouse.click(empty.x, empty.y);
  await page.waitForTimeout(400);
  check((await measures()).length === 0, `${label}: the next click on the map takes the line away`);
  await page.evaluate(() => window.__ws.host.showMeasureLine([[-3.601, 55.975], [-3.596, 55.977]], "370 m"));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check((await measures()).length === 0 && !/\n/.test((await labels())[0]), `${label}: so does Escape, with the place's size`);

  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 2).join(" | ")}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
