// A PDF's way in, by its number of pages (F184, U27; 1 Jan 2027): 1, 2, 3, 12 and 200 pages dropped, and what's offered for each; a longer one's small
// pictures to choose from and its page number to type; then its map placed, with the country taken from the place. Desktop and phone. The figure is made
// up from real OpenStreetMap lines, so it needs the network. Pictures go to /tmp/tobler-figure-pages/.
//   node --import ./scripts/route-local.mjs scripts/browser-figure-pages.mjs [phone | desktop] [--webkit] [--base=https://beta.asktobler.com/]
import { mkdirSync } from "node:fs";
import { PDFDocument, StandardFonts } from "../js/vendor/pdf-lib.js";
import { made, pdf, SITE, SIZE } from "./figure-made.mjs";
import { clickOnMap, launch, outline } from "./figure-panel.mjs";

const webkit = process.argv.includes("--webkit"), only = ["phone", "desktop"].find((v) => process.argv.includes(v)), OUT = "/tmp/tobler-figure-pages", MAP = 9, base = process.argv.find((a) => a.startsWith("--base="))?.slice(7);
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"} ${what}`); if (!ok) failed++; };
// a report of n pages of words, with the map on page `map`
async function report(n, map, one) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), src = await PDFDocument.load(one.buffer);
  for (let i = 1; i <= n; i++) {
    if (i === map) { doc.addPage((await doc.copyPages(src, [0]))[0]); continue; }
    const p = doc.addPage([595, 842]); for (let k = 0; k < 40; k++) p.drawText(`Page ${i}. Words about the scheme, line ${k + 1}, and what was found there.`, { x: 60, y: 780 - k * 17, size: 11, font });
  }
  return { name: `report-${n}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}
for (const label of ["desktop", "phone"].filter((l) => !only || l === only)) {
  const phone = label === "phone", { page, errors, close } = await launch({ phone, short: phone, webkit, ...(base ? { base } : {}) }), q = (s) => `#figure ${s}`;
  try {
    await page.route(/photon\.komoot|nominatim/, (r) => r.abort());
    const F = await made(page), one = await pdf(F), seen = (s) => page.locator(s).first().isVisible(), txt = (s) => page.textContent(q(s)), soon = (s, ms = 30000) => page.locator(s).first().waitFor({ timeout: ms }).then(() => true, () => false);
    const said = (s, re, ms = 30000) => page.waitForFunction(([s, src]) => new RegExp(src).test(document.querySelector(s).textContent), [q(s), re.source], { timeout: ms }).then(() => true, () => false);
    const drop = async (file) => { if (await seen("#figure")) await page.click(q('[data-op="close"]')); await page.evaluate(() => document.querySelectorAll(".figure-offer, .docread").forEach((e) => e.remove())); await page.setInputFiles("#site-file", file); };
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#figure *")].every((e) => !e.offsetParent || e.closest(".fig-view") || e.getBoundingClientRect().right <= innerWidth + 1));
    const drawn = () => page.evaluate(() => [...document.querySelectorAll(".fig-pictures button")].filter((b) => b.querySelector("canvas")?.width > 50).map((b) => +b.dataset.page));
    const shot = (n) => page.screenshot({ path: `${OUT}/${label}-${n}.png` });
    for (const n of [1, 2]) { await drop(await report(n, 1, one)); check(await soon(q(".fig-view")) && !(await seen(q(".fig-choose"))) && !(await seen(".figure-offer")) && !(await seen(".docread")) && !(await seen(q('[data-op="all"]'))), `${label}: ${n} page${n > 1 ? "s" : ""}: straight to the figure panel, the only offer`); }
    for (const n of [3, 12]) {
      await drop(await report(n, n === 3 ? 2 : MAP, one)); check(await soon('[data-op="figure-offer"]') && (await page.textContent(".figure-offer .row")).startsWith("Use a map in it") && !(await seen(".docread")) && !(await seen("#figure")), `${label}: ${n} pages: one card, its maps first, then its text`);
      await page.click('[data-op="figure-offer"]'); check(await soon(q(".fig-choose")) && (await page.locator(q(".fig-pictures button")).count()) === n && !(await seen(q(".fig-body"))), `${label}: and then its ${n} pages to choose from`);
    }
    await page.waitForTimeout(1500); let got = await drawn(); check(got.includes(1) && got.includes(3) && await wide(), `${label}: pictures of the pages in view are drawn (${got.join(", ")})`); await shot("1-choose");
    check(phone ? (await page.evaluate(() => document.activeElement?.id)) !== "fig-number" : (await page.evaluate(() => document.activeElement?.id)) === "fig-number", `${label}: ${phone ? "the keyboard isn't brought up" : "a number can be typed at once"}`);
    for (const bad of ["0", "99", "x"]) { await page.fill("#fig-number", bad); await page.click(q('[data-op="page"]')); check(/Type a page from 1 to 12/.test(await txt(".fig-choose .fig-problem")) && await seen(q(".fig-choose")), `${label}: page "${bad}" is asked for again`); }
    await page.fill("#fig-number", String(MAP)); await (phone ? page.click(q('[data-op="page"]')) : page.press("#fig-number", "Enter")); check(await said(".fig-hint", /to look closer/) && (await txt(".fig-page")) === "Page 9 of 12" && !(await seen(q(".fig-choose"))), `${label}: page 9, by its number`);
    await page.click(q('[data-op="all"]')); check(await soon(q('.fig-pictures [data-page="9"] canvas')), `${label}: back to all the pages, drawn again`); check(await page.evaluate(() => { const b = document.querySelector('.fig-pictures [aria-current]'), l = b?.closest(".fig-pictures").getBoundingClientRect(), r = b?.getBoundingClientRect(); return b?.dataset.page === "9" && r.top >= l.top - 1 && r.bottom <= l.bottom + 1; }), `${label}: the open one marked and in view`); await shot("2-back");
    await page.click(q('.fig-pictures [data-page="9"]')); await page.waitForTimeout(300); check(await seen(q(".fig-view")) && /to look closer/.test(await txt(".fig-hint")) && (await page.evaluate(() => document.querySelector("#figure .fig-view canvas").getBoundingClientRect().width)) > 50, `${label}: the same page again is there at once`);
    await page.click(q('[data-op="next"]')); check(await said(".fig-page", /Page 10 of 12/), `${label}: and the next page is still one press away`);
    // someone who doesn't wait
    await page.click(q('[data-op="all"]')); await page.click(q('.fig-pictures [data-page="7"]')); await page.click(q('[data-op="all"]')); await page.locator(q('.fig-pictures [data-page="9"]')).click(); check(await said(".fig-page", /Page 9 of 12/) && await said(".fig-hint", /to look closer/) && await seen(q(".fig-view")) && !(await seen(q(".fig-choose"))), `${label}: chosen twice without waiting, the last one stands`);
    await page.click(q('[data-op="all"]')); await page.click(q('[data-op="close"]')); await page.waitForTimeout(500); check(!(await seen("#figure")), `${label}: closed while its pages are being drawn, it's gone`);
    // a long one holds only what it shows
    await drop(await report(200, MAP, one)); await soon('[data-op="figure-offer"]'); await page.click('[data-op="figure-offer"]'); await soon(q(".fig-choose")); await page.waitForTimeout(1200);
    await page.evaluate(() => { const l = document.querySelector(".fig-pictures"); l.scrollTop = l.scrollHeight; }); await page.waitForFunction(() => document.querySelector('.fig-pictures [data-page="200"] canvas'), null, { timeout: 20000 }).catch(() => {}); got = await drawn();
    check(got.includes(200) && !got.includes(1) && got.length < 40, `${label}: 200 pages: the end is drawn when it's looked at, and the start let go (${got.length} held)`);
    // the country follows the place, and what the person chose stands
    await page.fill("#fig-number", String(MAP)); await page.click(q('[data-op="page"]')); await said(".fig-hint", /to look closer/);
    const country = () => page.inputValue("#fig-country"), place = async (v) => { await page.fill("#fig-place", v); await page.waitForTimeout(1500); return country(); };
    const where = { "51.45, 4.468": "other", "52.37, 4.89": "nl", "40.7, -74.0": "us", "-33.8, 151.0": "au", "54.6, -5.93": "other", "55.973, -3.611": "gb" }; // the first is in Belgium, about 2 km from the border; the fifth is Belfast
    for (const [p, k] of Object.entries(where)) { const was = await place(p); check(was === k, `${label}: ${p} is in ${k} (${was})`); }
    check((await place("")) === "", `${label}: the place cleared, the country is open again`); await page.selectOption("#fig-country", "us"); check((await place("55.973, -3.611")) === "us", `${label}: a country the person chose stands`);
    // placed from page 9
    await page.fill("#fig-scale", "25000"); await page.waitForTimeout(400); const button = () => page.evaluate(() => { const b = document.querySelector('#figure [data-op="place"]').getBoundingClientRect(), p = document.querySelector("#figure").getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return b.top >= p.top && b.bottom <= Math.min(p.bottom, innerHeight) && x?.dataset.op === "place"; });
    if (phone) { await page.evaluate(() => { document.activeElement.blur(); document.querySelector("#figure").scrollTop = 0; }); await page.waitForTimeout(300); check(await button(), "phone: once it's ready, Put it on the map is in sight from the top of the form"); check(/^Tap the figure/.test(await txt(".fig-hint")) && !/click/i.test(await page.locator("#figure").innerText()), "phone: it says tap, never click"); await shot("3-ready"); }
    await page.click(q('[data-op="place"]')); await page.locator(q(".fig-placed")).waitFor({ timeout: 240000 }); if (await seen(q('[data-op="accept"]'))) await page.click(q('[data-op="accept"]')); check(/the plan's key says which/.test(await txt(".fig-line-said")), `${label}: it says how to tell which line is the site's`);
    await clickOnMap(page, [(SITE[0][0] + SITE[1][0]) / 2 / SIZE[0], (SITE[0][1] + SITE[1][1]) / 2 / SIZE[1]]); await page.locator(q('[data-op="figure-keep"]')).waitFor({ timeout: 60000 }); await page.click(q('[data-op="figure-keep"]')); await page.waitForTimeout(600);
    const p = await outline(page); check(/Saved as a site/.test(await txt(".fig-saved .fig-step")) && /report-200\.pdf/.test(JSON.stringify(p.origin)) && /"page":9/.test(JSON.stringify(p.origin)), `${label}: placed and saved from page 9, and the site says so`);
    await page.click(q('[data-op="done"]')); check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  } catch (e) { check(false, `${label}: ${e.message}`); await page.screenshot({ path: `${OUT}/${label}-failed.png` }); }
  await close();
}
console.log(failed ? `${failed} FAILED` : "PASS browser-figure-pages"); process.exit(failed ? 1 : 0);
