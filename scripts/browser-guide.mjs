// Headless browser check of the guide and the map's data credits (3 Dec 2026). The ? in the header and the link under
// the ways to start drop the guide card (no model call); "how do I…" in the chat drops it through show_guide; findings
// on the map put their publishers and the OGL wording in the map's credits. Desktop and phone. Model scripted, no cost.
// Run: node --import ./scripts/route-local.mjs scripts/browser-guide.mjs [chrome path] [screenshot folder]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.argv[3] || null;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const msg = (content, stop = "end_turn") => ({ id: "m", type: "message", role: "assistant", stop_reason: stop, content, usage: { input_tokens: 1, output_tokens: 1 } });

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  // The model: first a show_guide call on "results", then a one-line answer.
  const queue = [
    msg([{ type: "tool_use", id: "t1", name: "show_guide", input: { topic: "outputs" } }], "tool_use"),
    msg([{ type: "text", text: "Open report is on the run card; the report has Save as PDF and Download data." }]),
  ];
  const sent = [];
  await page.route(/tobler-api.*\/v1\/messages/, (r) => {
    sent.push(JSON.parse(r.request().postData()));
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(queue.shift() || msg([{ type: "text", text: "Done." }])) });
  });
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  const card = () => page.evaluate(() => {
    const c = document.querySelectorAll(".guide-card");
    const last = c[c.length - 1];
    return { n: c.length, sections: last ? last.querySelectorAll("details").length : 0, open: last ? [...last.querySelectorAll("details[open]")].map((d) => d.dataset.section) : [],
      wide: document.documentElement.scrollWidth > innerWidth,
      docs: last ? [...last.querySelectorAll("a")].map((a) => `${a.getAttribute("href")}|${a.target}`) : [] };
  });

  const helpBox = await page.evaluate(() => { const b = document.getElementById("help").getBoundingClientRect(); return { w: Math.round(b.width), visible: b.width > 0 && b.height > 0 }; });
  check(helpBox.visible, `${label}: the ? is in the header (${helpBox.w} px)`);
  await page.click("#help");
  let c = await card();
  check(c.n === 1 && c.sections === 8 && c.open.join() === "site", `${label}: the ? drops the guide, eight sections, the first open (${c.n}, ${c.sections}, ${c.open})`);
  check(sent.length === 0, `${label}: no model call for the guide`);
  check(c.docs[0] === "help/index.html|_blank" && c.docs.includes("help/outputs.html|_blank") && c.docs.length === 7, `${label}: the card links the documentation and each section's page, in a new tab (${c.docs.length})`);
  const linked = await page.evaluate(async () => Promise.all([...document.querySelectorAll(".guide-card a")].map(async (a) => (await fetch(a.href)).ok)));
  check(linked.every(Boolean), `${label}: every docs page the card links is served`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/guide-${label}.png` });
  await page.click("[data-open-guide]");
  c = await card();
  check(c.n === 1, `${label}: the link under the ways to start shows it again, without stacking (${c.n})`);
  check(!c.wide, `${label}: nothing runs off the side`);

  // Asking in the chat: the analyst's show_guide drops the card opened at its topic.
  await page.fill("#say", "where do I download the data?");
  await page.click(".send");
  await page.waitForFunction(() => [...document.querySelectorAll(".msg.analyst")].some((m) => /Open report is on the run card/.test(m.textContent)), null, { timeout: 20000 });
  c = await card();
  check(c.n === 1 && c.open.join() === "outputs", `${label}: "where do I download the data?" shows the guide at Reports, data and sharing (${c.open})`);
  const toolResult = sent[1]?.messages?.at(-1)?.content?.find?.((x) => x.type === "tool_result");
  const resultText = typeof toolResult?.content === "string" ? toolResult.content : JSON.stringify(toolResult?.content || "");
  check(/Download data/.test(resultText) && /How your work is saved/.test(resultText) && /guide card is on screen/.test(resultText) && /asktobler\.com\/help\/outputs\.html/.test(resultText), "the analyst is given the guide's text with the card");
  await page.waitForTimeout(900);
  const seen = await page.evaluate(() => { const d = document.querySelector('.guide-card details[open]').getBoundingClientRect(), v = document.getElementById("conversation").getBoundingClientRect(); return d.top < v.bottom && d.bottom > v.top; });
  check(seen, `${label}: the opened section is in view in the conversation`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/guide-${label}-asked.png` });

  // Findings on the map: credits name the publishers and say the OGL wording.
  await page.evaluate(() => {
    window.__ws.host.addFindings([{ id: "X1", name: "Somewhere SSSI", geometry: { type: "Point", coordinates: [-3.6, 55.97] }, distance_km: 1 }], { dataset: "SSSI, Scotland", publisher: "NatureScot", licence: "Open Government Licence v3.0" });
  });
  await page.waitForTimeout(400);
  const credits = await page.evaluate(() => document.querySelector(".maplibregl-ctrl-attrib-inner")?.textContent || "");
  check(/NatureScot/.test(credits) && /Open Government Licence v3\.0/.test(credits), `${label}: the map's credits name the publisher and the OGL (${credits.slice(0, 160)})`);
  await page.evaluate(() => window.__ws.host.clearFindings());
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => document.querySelector(".maplibregl-ctrl-attrib-inner")?.textContent || "");
  check(!/NatureScot/.test(after), `${label}: cleared findings take their credits with them`);
  check(!errors.length, `${label}: no page errors${errors.length ? ` (${errors.join("; ").slice(0, 200)})` : ""}`);
  await page.close();
}
await browser.close();
for (const r of results) console.log(r);
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
