// The figure panel (js/ws/figurepanel.js; V1, a trial on the preview, 25 Dec 2026), worked as a person would on a made-up figure
// drawn here from Tobler's real copy of OpenStreetMap, so where its site belongs is known and no one's drawing is used. Desktop
// and phone. Needs the network (the map lines), as browser-figure-time does. Pictures go to /tmp/tobler-figure/.
//   node --import ./scripts/route-local.mjs scripts/browser-figure.mjs [phone | desktop] [--webkit] [--base=https://beta.asktobler.com/]
// Real figures are private: tobler-skills eval/figures/runner/panel.py puts them through the same panel.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PDFDocument, rgb } from "../js/vendor/pdf-lib.js";
import { distanceKm } from "../js/measure.js";
import { clickAt, launch, outline, run } from "./figure-panel.mjs";

const webkit = process.argv.includes("--webkit"), base = process.argv.find((a) => a.startsWith("--base="))?.slice(7), only = ["phone", "desktop"].find((v) => process.argv.includes(v)), OUT = "/tmp/tobler-figure";
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"} ${what}`); if (!ok) failed++; };
const SITE = [[620, 520], [1120, 450], [1420, 760], [1330, 1180], [880, 1240], [560, 920]], SIZE = [2000, 1500], FRAME = [60, 60, 1620, 1440], SCALE = 25000, WHERE = [-3.625, 55.965];

// Draws the figure in the page (the map lines come through Tobler's own reader): { full, bare (without the site's line), truth }.
async function made(page) {
  return page.evaluate(async ({ SITE, SIZE, FRAME, SCALE, WHERE }) => {
    const [{ readGround, metresAbout }, { pinnedOsm }] = await Promise.all([import("./js/figureground.js"), import("./js/pins.js")]), m = 2.4, turn = 0.02, mid = [(FRAME[0] + FRAME[2]) / 2, (FRAME[1] + FRAME[3]) / 2], { inv } = metresAbout(WHERE);
    const g = await readGround({ start: WHERE, half_m: 2700, kinds: ["roads", "water"], market: "uk", pins: pinnedOsm({ pins: await (await fetch("catalogue/pins.json")).json() }) });
    if (g.why) throw new Error(g.why);
    const cos = Math.cos(turn) / m, sin = Math.sin(turn) / m, at = (x, y) => [mid[0] + x * cos + y * sin, mid[1] + x * sin - y * cos], back = ([px, py]) => { const u = (px - mid[0]) * m, v = (py - mid[1]) * m; return inv([u * Math.cos(turn) + v * Math.sin(turn), u * Math.sin(turn) - v * Math.cos(turn)]); };
    const draw = ({ line = true, bar = true, off = false } = {}) => {
      const c = document.createElement("canvas"), k = c.getContext("2d"); [c.width, c.height] = SIZE;
      k.fillStyle = "#fff"; k.fillRect(0, 0, ...SIZE); k.save(); k.beginPath(); k.rect(FRAME[0], FRAME[1], FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]); k.clip(); k.lineJoin = "round";
      for (const { kind, xy } of g.lines) { k.beginPath(); for (let i = 0; i < xy.length; i += 2) k[i ? "lineTo" : "moveTo"](...at(xy[i], xy[i + 1])); k.strokeStyle = kind === "roads" ? "#8a8a86" : "#6aa5cd"; k.lineWidth = kind === "roads" ? 4 : 2; k.stroke(); }
      if (line) { k.strokeStyle = "#d3202a"; k.lineWidth = 5; k.beginPath(); (off ? [[60, 500], [900, 480], [1200, 900], [60, 1200]] : SITE).forEach((p, i) => k[i ? "lineTo" : "moveTo"](...p)); if (!off) k.closePath(); k.stroke(); }
      k.restore(); k.strokeStyle = "#17212b"; k.lineWidth = 3; k.strokeRect(FRAME[0], FRAME[1], FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]);
      k.fillStyle = "#17212b"; k.font = "30px sans-serif"; ["A made-up site", "Figure 1"].forEach((t, i) => k.fillText(t, 1660, 900 + i * 50));
      const px = 500 / m; // a 500 m bar: black and white blocks, or one bare line with ticks, which code doesn't find
      if (bar) { for (let i = 0; i < 4; i++) { k.fillStyle = i % 2 ? "#fff" : "#000"; k.fillRect(1660 + (i * px) / 4, 1100, px / 4, 12); } k.strokeStyle = "#000"; k.lineWidth = 2; k.strokeRect(1660, 1100, px, 12); } else { k.strokeStyle = "#777"; k.lineWidth = 2; k.beginPath(); k.moveTo(1660, 1092); k.lineTo(1660, 1106); k.lineTo(1660 + px, 1106); k.lineTo(1660 + px, 1092); k.stroke(); }
      return c;
    };
    const url = (c) => c.toDataURL("image/png"), full = draw(), side = document.createElement("canvas"); // on its side: a quarter turn clockwise puts it right
    [side.width, side.height] = [SIZE[1], SIZE[0]]; const s = side.getContext("2d"); s.translate(0, SIZE[0]); s.rotate(-Math.PI / 2); s.drawImage(full, 0, 0);
    return { full: url(full), bare: url(draw({ line: false })), side: url(side), nobar: url(draw({ bar: false })), off: url(draw({ off: true })), truth: SITE.map(back), bar_px: 500 / m, m };
  }, { SITE, SIZE, FRAME, SCALE, WHERE });
}
const png = (name, url) => ({ name, mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") });
async function pdf(F) { // the page as a PDF: the map a picture, the site's line drawn as a line; 1:25,000 fits the page's own size
  const doc = await PDFDocument.create(), k = (F.m * 72) / (SCALE * 0.0254), p = doc.addPage([SIZE[0] * k, SIZE[1] * k]), im = await doc.embedPng(Buffer.from(F.bare.split(",")[1], "base64"));
  p.drawImage(im, { x: 0, y: 0, width: SIZE[0] * k, height: SIZE[1] * k });
  p.drawSvgPath(`M${SITE.map(([x, y]) => `${x * k} ${y * k}`).join("L")}Z`, { x: 0, y: SIZE[1] * k, borderColor: rgb(0.83, 0.13, 0.16), borderWidth: 5 * k });
  return { name: "Figure 1.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}
const share = ([x, y]) => [x / SIZE[0], y / SIZE[1]], CLICK = share([(620 + 1120) / 2, (520 + 450) / 2]), START = "55.973, -3.611"; // a kilometre or so off, as a village's name is
// how far the kept corners are from where they belong, at worst
const out_m = (geometry, truth) => Math.max(...truth.map((t) => Math.min(...geometry.coordinates.flat(geometry.type === "Polygon" ? 1 : 2).map((q) => distanceKm(t, q) * 1000))));

// A person who doesn't wait: each step is taken while the last is still being worked out, and nothing may stick (25 Dec 2026).
async function hurried(page, file) {
  const said = (s, re, ms = 20000) => page.waitForFunction(([s, src]) => new RegExp(src).test(document.querySelector(`#figure ${s}`).textContent), [s, re.source], { timeout: ms }).then(() => true, () => false);
  const bar = (v) => page.evaluate((v) => { const b = document.querySelector("#fig-bar"); b.value = v; b.dispatchEvent(new Event("change")); }, v); // no wait for the reply
  await page.evaluate(() => document.querySelector('.tools [data-action="figure"]').click());
  await page.setInputFiles('#figure input[type="file"]', file);
  const open = () => said(".fig-hint", /line to go close/);
  await open(); await clickAt(page, [0.5, 0.5]).catch(() => {}); // close in, so the next click picks
  await page.click('#figure [data-op="turn"]'); await open();
  for (let i = 0; i < 3; i++) await page.click('#figure [data-op="turn"]'); // three more at once: upright again
  check(await open(), "desktop: turned three times without waiting, the page still opens");
  await page.fill("#fig-place", "55.973, -3.611");
  await bar("500 m"); await clickAt(page, CLICK);
  check(await said(".fig-line-said", /Got it/) && await said(".fig-bar-said", /Found the bar/), "desktop: the line clicked while the bar is looked for: both are found");
  check(await page.locator('#figure [data-op="place"]').isEnabled(), "desktop: and it can be placed");
  await bar("400 m"); await bar(""); await page.fill("#fig-scale", "25000"); await page.selectOption("#fig-sheet", "A3");
  check(!(await said(".fig-bar-said", /Looking/, 1500)) && await page.locator('#figure [data-op="place"]').isEnabled(), "desktop: the bar cleared while it's looked for: the printed scale will do");
  await clickAt(page, CLICK); await page.click('#figure [data-op="turn"]'); await open();
  await clickAt(page, [0.4, 0.5]); await clickAt(page, [0.4, 0.5]);
  check(await said(".fig-line-said", /Got it|Couldn't read|No site/), "desktop: turned while the line is read: the next click is taken");
  await page.click('#figure [data-op="close"]');
}

for (const label of ["desktop", "phone"].filter((l) => !only || l === only)) {
  const { page, errors, sent, close } = await launch({ phone: label === "phone", webkit, ...(base ? { base } : {}) }), shot = `${OUT}/${label}`;
  try {
    const F = await made(page), wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#figure *, .figure-result *")].every((e) => !e.offsetParent || e.closest(".fig-view") || e.getBoundingClientRect().right <= innerWidth + 1));
    const keep = async (r, what) => {
      check(r.placed, `${label}: ${what} is placed in ${Math.round(r.seconds)} s (${(r.said || r.line).split("\n")[0]})`); if (!r.placed) { console.log(r.details); return; }
      check(await wide(), `${label}: nothing runs off the side of the screen`);
      const n = await page.evaluate(() => window.__ws.host.places().length); await page.click('[data-op="figure-keep"]'); await page.waitForTimeout(600);
      const p = await outline(page), d = p && out_m(p.geometry, F.truth), claimed = p?.origin.crs.accuracy_m;
      check((await page.evaluate(() => window.__ws.host.places().length)) === n + 1 && p.status === "accepted" && p.origin.method === "file", `${label}: kept as a site`);
      check(d <= claimed && d < 12, `${label}: ${d?.toFixed(1)} m out at the worst corner, against the ${claimed} m claimed`);
      check(p.origin.figure?.trial && /OpenStreetMap/.test(p.origin.crs.how) && !/data:image|base64/.test(JSON.stringify(p)), `${label}: the site says how it was made, and holds no picture`);
      check(!(await page.locator(".figure-result").count()) && !(await page.locator("#figure").isVisible()), `${label}: the panel is gone`);
    };
    if (label === "desktop") {
      // a drop and a paste made in the page: Safari's engine doesn't hand a made-up event its files, so there they aren't tested
      if (await page.evaluate(() => /Chrome/.test(navigator.userAgent))) {
        const give = (how) => page.evaluate(async ([url, how]) => { const b = await (await fetch(url)).blob(), dt = new DataTransfer(); dt.items.add(new File([b], "figure.png", { type: "image/png" })); if (how === "drop") document.querySelector("#map").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); else document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, [F.full, how]);
        await give("drop"); await page.locator("#figure .fig-body").waitFor({ timeout: 20000 }); check(true, "desktop: a picture dropped on the map opens the panel"); await page.click('#figure [data-op="close"]');
        await give("paste"); await page.locator("#figure .fig-body").waitFor({ timeout: 20000 }); check(true, "desktop: a picture pasted opens it too");
        // the place search: names come back to pick from; a search that's down is said to be down, never "nothing found"
        let typed = "";
        const say = async (photon, nominatim) => { await page.route(/photon\.komoot/, photon); await page.route(/nominatim/, nominatim); await page.fill("#fig-place", ""); await page.fill("#fig-place", `Linlithgow${Math.random() < 0.5 ? " " : ""}${photon.name}`); await page.waitForTimeout(1200); if (photon.name !== "up" && photon.name !== "none") { typed = await page.textContent("#figure .fig-place-said"); await page.press("#fig-place", "Enter"); await page.waitForTimeout(1800); } const t = [await page.locator("#figure .fig-found").innerText().catch(() => ""), await page.textContent("#figure .fig-place-said")]; await page.unroute(/photon\.komoot/); await page.unroute(/nominatim/); return t; };
        const json = (j) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(j) }), nom = [{ osm_type: "node", osm_id: 1, name: "Linlithgow", display_name: "Linlithgow, Scotland", lat: "55.97", lon: "-3.6", class: "place", type: "town" }];
        const up = function up(r) { return r.fulfill(json({ features: [{ geometry: { type: "Point", coordinates: [-3.6, 55.97] }, properties: { name: "Linlithgow", osm_type: "N", osm_id: 1, osm_value: "town", county: "West Lothian" } }] })); }, none = function none(r) { return r.fulfill(json({ features: [] })); }, down = function down(r) { return r.abort(); };
        check(/Linlithgow/.test((await say(up, down))[0]), "desktop: names are offered to pick from");
        check(/Linlithgow/.test((await say(down, (r) => r.fulfill(json([...nom, { ...nom[0], osm_id: 2, name: "Linlithgow Bridge", display_name: "Linlithgow Bridge, Scotland", lon: "-3.63" }]))))[0]) && /Press Enter/.test(typed), "desktop: with the first place search down, Enter asks the second");
        const no = await say(none, down), off = await say(function off(r) { return r.abort(); }, down);
        check(/Nothing found/.test(no[1]) && /didn't answer/.test(off[1]), `desktop: none found and no answer are told apart (${off[1]})`);
        await page.keyboard.press("Escape"); check(!(await page.locator("#figure").isVisible()), "desktop: Escape closes it");
      } else console.log("NOT TESTED here: dropping, pasting, the place search");
      let r = await run(page, { buffer: await pdf(F), place: START, scale: SCALE, click: CLICK, shot }); check(/by vectors/.test(r.details), "desktop: a PDF's own line is read"); await keep(r, "a PDF by its printed scale");
      r = await run(page, { buffer: png("side.png", F.side), place: START, bar: "500 m", click: CLICK, turn: 1 }); check(/Found the bar/.test(r.bar), "desktop: the scale bar is found"); await keep(r, "a screenshot on its side, turned, by its scale bar");
      r = await run(page, { buffer: png("off.png", F.off), place: START, bar: "500 m", click: share([480, 490]) }); check(!r.placed && /runs off the map/.test(r.line) && /the site's line/.test(r.missing), `desktop: a line that runs off the map gives no site (${r.line})`); await page.click('#figure [data-op="close"]');
      r = await run(page, { buffer: png("wrong.png", F.full), place: "57.2, -4.6", bar: "500 m", click: CLICK, shot: `${OUT}/refused` }); check(!r.placed && /can't be placed safely/.test(r.said), `desktop: the wrong place is refused, in words (${r.said})`); await page.click('#figure [data-op="close"]');
      await hurried(page, png("hurry.png", F.full));
    } else {
      const y = 1106, ends = [share([1660, y]), share([1660 + F.bar_px, y])], r = await run(page, { buffer: png("nobar.png", F.nobar), place: START, bar: "500 m", ends, click: CLICK, shot }); check(/Couldn't find the bar/.test(r.bar), "phone: a bar that can't be found is asked for"); await keep(r, "a screenshot by two taps on its bar");
    }
    const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })); check(!/data:image|base64|iVBOR/.test(kept), `${label}: the browser kept no picture`);
    check(!sent.some((s) => /data:image|iVBOR|%PDF/.test(s.body) || s.body.length > 50000), `${label}: nothing of the figure was sent (${sent.length} posts)`);
    assert.deepEqual(errors, []);
  } catch (e) { check(false, `${label}: ${e.message}`); await page.screenshot({ path: `${shot}-failed.png` }); }
  await close();
}
console.log(failed ? `${failed} FAILED` : "PASS browser-figure"); process.exit(failed ? 1 : 0);
