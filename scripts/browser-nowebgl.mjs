// Headless browser check of the workspace without WebGL (fault 10, 8 Dec): the map's place says plainly that it can't
// be shown, nothing throws, and the message box is off and says why. Desktop and phone. Model scripted, no cost.
// Run: node --import ./scripts/route-local.mjs scripts/browser-nowebgl.mjs [chrome path] [screenshot folder]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.argv[3] || null;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const msg = (content) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content, usage: { input_tokens: 1, output_tokens: 1 } });

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A browser with WebGL switched off: every WebGL context request fails, as it does there.
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/i.test(kind) ? null : get.call(this, kind, ...a); };
  });
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  let asked = 0;
  await page.route(/tobler-api.*\/v1\/messages/, (r) => { asked++; r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(msg([{ type: "text", text: "Unexpected." }])) }); });
  await page.goto("http://localhost:8000/");
  await page.waitForSelector("#map .no-map", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const said = await page.evaluate(() => document.querySelector("#map .no-map")?.textContent || "");
  check(/can't be shown/.test(said) && /WebGL/.test(said), `${label}: the map's place says it can't be shown, and why`);
  check(await page.evaluate(() => !!document.querySelector(".welcome")), `${label}: the rest of the page started (the welcome card is there)`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/nowebgl-${label}.png` });
  // The conversation needs the map, so its box is off and says why; a message typed anyway does nothing and throws nothing.
  const box = await page.evaluate(() => { const s = document.getElementById("say"); return { off: s.disabled, why: s.placeholder }; });
  check(box.off && /map can't start/.test(box.why), `${label}: the message box is off and says why ("${box.why}")`);
  await page.evaluate(() => { const s = document.getElementById("say"); s.disabled = false; s.value = "Hello"; document.getElementById("ask").requestSubmit(); });
  await page.waitForTimeout(800);
  check(asked === 0, `${label}: nothing is sent to the model without a map`);
  check(!errors.length, `${label}: no page errors${errors.length ? ` (${errors.slice(0, 3).join(" | ")})` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
