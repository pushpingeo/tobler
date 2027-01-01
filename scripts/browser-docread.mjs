// Headless browser check of a document dropped on the page (13 Dec 2026; js/ws/docreader.js): a PDF with text and no
// map is offered for reading with what goes where; nothing is sent before "Read it"; the reading (faked) is shown with
// its pages; a coordinate the document doesn't print is left out; a width makes the site from the turbines and the
// screen is asked for in the document's words, held at its plan card. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-docread.mjs [chrome path]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const FIX = new URL("../test/fixtures/pdf/scoping-text.pdf", import.meta.url).pathname;
const extract = {
  site: { name: "Glen Example", where: "approximately 4 km north of Exampletown", where_page: 2 },
  proposal: { asset: "onshore wind farm", units: 3, unit_word: "turbines", tip_height_m: 180, capacity_as_written: "up to 18 MW", pages: [2] },
  coordinates: { system_as_written: "not stated", axis_words: ["Easting", "Northing"], page: 3, table: "Table 2.1: Turbine Locations",
    points: [{ label: "1", a: "263380", b: "900425" }, { label: "2", a: "264518", b: "902628" }, { label: "3", a: "264192", b: "901418" }, { label: "4", a: "265999", b: "903999" }] },
  assessments: [{ topic: "Landscape and visual", study_area: "35 km", page: 2 }],
};
const reply = { content: [{ type: "text", text: "A scoping report for three turbines north of Exampletown.\n```json\n" + JSON.stringify(extract) + "\n```" }], usage: { input_tokens: 400, output_tokens: 300 } };
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
for (const [label, vp] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [], reads = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*\/v1\/read$/, (r) => { reads.push(JSON.parse(r.request().postData())); r.fulfill({ json: reply }); });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata|nominatim|photon|epsg|\/v1\/messages)/, (r) => r.abort());
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await page.setInputFiles("#site-file", FIX);
  await page.waitForSelector(".figure-offer .question", { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200); // the card scrolls into view
  const both = await page.evaluate(() => { const c = document.querySelector(".figure-offer"), v = document.querySelector("#conversation").getBoundingClientRect(), b = [...(c?.querySelectorAll("button") || [])]; return { words: b.map((x) => x.textContent), seen: b.length > 0 && b.every((x) => { const r = x.getBoundingClientRect(); return r.top >= v.top && r.bottom <= v.bottom; }), other: document.querySelectorAll(".docread").length }; });
  check(both.words[0] === "Use a map in it" && both.words[1] === "Read its text" && both.seen && !both.other, `${label}: one card offers its maps first, then its text, both in view (${both.words.join(" / ")})`);
  await page.screenshot({ path: `/tmp/browser-docread-offer-${label}.png` });
  await page.click('[data-op="figure-offer"]'); await page.locator("#figure .fig-choose").waitFor({ timeout: 30000 }).catch(() => {});
  check((await page.locator("#figure .fig-pictures button").count()) === 3 && !(await page.locator("#figure .fig-body").isVisible()), `${label}: its maps: the figure panel opens with its pages to choose from`);
  await page.click('#figure [data-op="close"]');
  await page.waitForSelector(".docread .question", { timeout: 60000 }).catch(() => {});
  const offer = await page.evaluate(() => document.querySelector(".docread")?.textContent || "");
  check(/scoping-text\.pdf: 3 pages/.test(offer) && /Anthropic/.test(offer) && /The file stays here\. Only what.s read from it/.test(offer), `${label}: the offer says what goes where (${offer.slice(0, 90)})`);
  check(!reads.length, `${label}: nothing is sent before the yes`);
  await page.click(".docread button.primary");
  await page.waitForSelector(".docread.result", { timeout: 20000 }).catch(() => {});
  const res = await page.evaluate(() => document.querySelector(".docread.result")?.textContent || "");
  check(reads.length === 1 && reads[0].document.pages.length === 3 && reads[0].skill.version === "1.1", `${label}: one reading, three pages, the skill's version`);
  check(/3 turbines from Table 2\.1.*page 3/.test(res) && /1 left out \(4: not printed/.test(res), `${label}: three turbines kept with their page, the unprinted one left out`);
  check(/British National Grid is assumed/.test(res), `${label}: the grid guess is said`);
  const widths = await page.evaluate(() => [...document.querySelectorAll(".docread.result .row button")].map((b) => b.textContent));
  check(widths.length === 3, `${label}: three widths offered (${widths.join(", ")})`);
  await page.locator(".docread.result .row button").nth(1).click();
  await page.waitForSelector(".plan-card", { timeout: 30000 }).catch(() => {});
  const after = await page.evaluate(() => ({ site: [...document.querySelectorAll(".docread.result p")].map((p) => p.textContent).find((t) => /Site set/.test(t)) || "",
    said: [...document.querySelectorAll(".msg.you, .msg.user")].map((m) => m.textContent).pop() || "", plan: !!document.querySelector(".plan-card"), planned: [...document.querySelectorAll(".plan-card dt")].find((d) => /Planned/.test(d.textContent))?.nextElementSibling?.textContent || "",
    origin: (() => { const p = window.__ws?.W?.places?.at?.(-1) || null; return p ? { doc: p.origin?.document?.file, how: p.origin?.crs?.how } : null; })() }));
  check(/Site set: Glen Example turbines/.test(after.site), `${label}: the site is made (${after.site.slice(0, 90)})`);
  check(/onshore wind farm: 3 turbines, 180 m to blade tip, up to 18 MW \(scoping-text\.pdf, page 2\)/.test(after.said), `${label}: the screen is asked for in the document's words (${after.said.slice(0, 90)})`);
  check(after.plan && /onshore wind/i.test(after.planned), `${label}: the screen waits at its plan card, planned as onshore wind (${after.planned.slice(0, 80)})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 2).join(" | ")}` : ""}`);
  await page.screenshot({ path: `/tmp/browser-docread-${label}.png` });
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed ? `${failed} failed` : `${results.length} checks passed`);
process.exit(failed ? 1 : 0);
