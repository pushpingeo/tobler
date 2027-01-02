// What a person has to press or read next is on the screen (U28, 1 Jan: "Screen it", "Run the study" and a study's progress
// card were each just under the fold, with nothing to say so). Three window sizes, the small ones being where it happened:
//   0. a site drawn by hand: "Screen it" on its card is in view;
//   1. a study asked for in the message that also makes the site: its plan card's button is in view when the turn ends;
//   2. pressed, the progress card is in view, whole if it fits;
//   3. a person's own scroll isn't undone.
// The model is scripted and the sources are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-inview.mjs [chrome path]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome", SHOTS = process.env.SHOTS || "/tmp";
const msg = (content, stop_reason) => ({ id: "m", type: "message", role: "assistant", stop_reason, content, usage: { input_tokens: 100, output_tokens: 10 } });
const toolUse = (name, input) => msg([{ type: "tool_use", id: `t${Date.now()}`, name, input }], "tool_use");
const text = (t) => msg([{ type: "text", text: t }], "end_turn");
function model(body) {
  if (body.prompt?.kind === "study") return text("{}");
  const last = body.messages.at(-1);
  if (typeof last.content === "string") return toolUse("find_place", { query: /Pass "([^"]+)" to find_place/.exec(last.content)?.[1] || "55.905, -3.66" });
  const raw = last.content.find((b) => b.type === "tool_result").content, out = JSON.parse(typeof raw === "string" ? raw : raw[0].text);
  if (out.candidates) return toolUse("make_place", { anchor: out.candidates[0].id, shape: "square", area_km2: 0.06, name: "Test field", words: "6 ha centred on the coordinates", match: "named_place", reason: "typed coordinates" });
  if (!out.held && !out.checks) return toolUse("run_study", { place: "Test field", study: "contamination-desk-study" });
  return text("The plan is on the card.");
}
const results = [];
const check = (ok, what) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [label, opts] of [["small laptop", { viewport: { width: 1280, height: 720 } }], ["laptop", { viewport: { width: 1280, height: 820 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\//, (r) => (/tobler-api[^/]*\/(skills|logs)$/.test(r.request().url()) ? r.fallback() : r.abort()));
  await page.route(/tobler-api.*\/v1\/messages/, async (r) => { const b = JSON.parse(r.request().postData()); if (b.prompt?.kind === "study") await new Promise((d) => setTimeout(d, 8000)); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(b)) }).catch(() => {}); });
  await page.route(/tobler-api.*\/atlas/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 60000 });
  // How much of an element is inside the conversation's window: 1 is all of it.
  const seen = (sel) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].at(-1); if (!e) return null; const c = document.getElementById("conversation").getBoundingClientRect(), r = e.getBoundingClientRect(); return +(Math.max(0, Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top)) / Math.min(r.height, c.height)).toFixed(2); }, sel);

  // A site drawn by hand: its first analysis is a press away, not under its measurements (1 Jan; the card was 133 px too long).
  await page.evaluate(() => { document.getElementById("drawbtn").click(); document.querySelector('#tools [data-mode="point"]').click(); });
  await page.waitForTimeout(500);
  const at = label === "phone" ? [200, 180] : [900, 300];
  if (label === "phone") await page.touchscreen.tap(...at); else await page.mouse.click(...at);
  await page.waitForSelector(".shape .facts dd", { state: "attached", timeout: 15000 });
  await page.waitForTimeout(2200);
  const first = await seen('.shape .analyse [data-op="screen"]');
  check(first === 1, `${label}: a drawn site's "Screen it" is in view (${first} of it)`);
  check(await page.evaluate(() => { const m = document.querySelector(".shape .measures"); return !m.open && /Centre|Location/.test(m.textContent); }), `${label}: its measurements are behind a line of their own`);
  await page.screenshot({ path: `${SHOTS}/inview-drawn-${label.replace(" ", "-")}.png` });

  await page.fill("#say", "Contamination desk study for a 6 ha site centred on 55.905, -3.66");
  await page.press("#say", "Enter");
  await page.waitForSelector(".plan-card:not(.done) .go", { timeout: 60000 });
  await page.waitForFunction(() => !document.getElementById("ask").classList.contains("busy"), null, { timeout: 60000 });
  await page.waitForTimeout(2200);
  const go = await seen(".plan-card .go");
  check(go === 1, `${label}: the plan's button is in view when the turn ends (${go} of it)`);
  await page.screenshot({ path: `${SHOTS}/inview-plan-${label.replace(" ", "-")}.png` });
  await page.locator(".plan-card .go").last().evaluate((b) => b.click());
  await page.waitForSelector(".progress", { timeout: 15000 });
  await page.waitForTimeout(2000);
  const wait = await seen(".progress");
  check(wait >= 0.95, `${label}: the progress card is in view (${wait} of it)`);
  await page.screenshot({ path: `${SHOTS}/inview-wait-${label.replace(" ", "-")}.png` });
  // Someone who scrolls as a card arrives is left where they went.
  const kept = await page.evaluate(async () => {
    const conv = document.getElementById("conversation"), card = [...conv.querySelectorAll(".progress")].at(-1);
    conv.scrollTop = 0; await new Promise((r) => setTimeout(r, 900)); const at = conv.scrollTop; return { at, card: !!card };
  });
  check(kept.card && kept.at === 0, `${label}: scrolled away, it stays there (${kept.at})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
process.exit(results.every(Boolean) ? 0 : 1);
