// Headless browser check of the welcome card's ways to start (1 Dec, night): four rows, each doing what it says.
// The two quoted rows send their example; "Draw it on the map" opens the drawing tools; "Use a site file" opens the
// file picker. The described place changes on a reload. Desktop and phone. Model scripted, no cost.
// Run: node --import ./scripts/route-local.mjs scripts/browser-welcome.mjs [chrome path] [screenshot folder]
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.argv[3] || null;
const EXAMPLES = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).examples;
const PLACES = [...EXAMPLES.local, ...EXAMPLES.regional, ...(EXAMPLES.global || [])];
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const msg = (content) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content, usage: { input_tokens: 1, output_tokens: 1 } });

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  const sent = [];
  await page.route(/tobler-api.*\/v1\/messages/, (r) => {
    sent.push(JSON.parse(r.request().postData()));
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(msg([{ type: "text", text: "Done." }])) });
  });
  const load = async () => { await page.goto("http://localhost:8000/"); await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 }); await page.waitForTimeout(800); };
  const read = () => page.evaluate(() => ({
    rows: [...document.querySelectorAll(".welcome .start")].map((b) => ({ title: b.querySelector("b").textContent, second: b.querySelector(".start-eg, .start-how").textContent, h: Math.round(b.getBoundingClientRect().height) })),
    place: document.querySelector('[data-example="place"]').textContent, coords: document.querySelector('[data-example="coordinates"]').textContent,
    card: Math.round(document.querySelector(".welcome").getBoundingClientRect().height), room: Math.round(document.getElementById("conversation").getBoundingClientRect().height),
    wide: document.documentElement.scrollWidth > innerWidth, oldList: !!document.querySelector(".examples"),
  }));

  await load();
  const a = await read();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/welcome-${label}.png` });
  check(a.rows.length === 4 && !a.oldList, `${label}: four ways to start, and the old list of three examples is gone (${a.rows.map((r) => r.title).join("; ")})`);
  check(PLACES.includes(a.place), `${label}: "Describe a place" shows an example from the profile (${a.place})`);
  check(EXAMPLES.coordinates.includes(a.coords), `${label}: "Paste coordinates" shows the profile's coordinates example (${a.coords})`);
  check(a.rows.every((r) => r.h >= 44), `${label}: every row is at least 44 px tall (${a.rows.map((r) => r.h).join(", ")})`);
  check(!a.wide, `${label}: nothing runs off the side`);
  console.log(`${label}: welcome card ${a.card} px in a conversation of ${a.room} px`);

  // A reload never shows the same described place twice running.
  const seen = [a.place];
  for (let i = 0; i < 3; i++) { await load(); seen.push((await read()).place); }
  check(seen.every((p, i) => !i || p !== seen[i - 1]), `${label}: the described place changes on every reload (${seen.map((p) => p.slice(9, 40)).join(" | ")})`);

  // On a phone a returning visitor's sheet starts closed, so the map shows; open it as a tap on the handle would.
  await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  // Draw it on the map: the drawing tools open.
  await page.click('.start[data-start="draw"]');
  check(await page.evaluate(() => !document.getElementById("tools").hidden && document.getElementById("drawbtn").getAttribute("aria-expanded") === "true"), `${label}: "Draw it on the map" opens the drawing tools`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/welcome-${label}-draw.png` });
  await page.click('#tools [data-action="done"]');
  await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));

  // Use a site file: the file picker opens.
  const chooser = page.waitForEvent("filechooser", { timeout: 4000 }).catch(() => null);
  await page.click('.start[data-start="file"]');
  check(!!(await chooser), `${label}: "Use a site file" opens the file picker`);

  // Paste coordinates: the quoted example is sent as it reads, with the coordinates read in code for the analyst.
  const coords = (await read()).coords;
  await page.click('.start:has([data-example="coordinates"])');
  await page.waitForFunction(() => document.querySelector(".msg.user"), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
  const said = await page.evaluate(() => document.querySelector(".msg.user")?.textContent);
  const toModel = JSON.stringify(sent[0]?.messages?.at(-1)?.content || "");
  check(said === coords, `${label}: tapping the row sends its example, word for word (${said})`);
  check(sent.length >= 1 && toModel.includes(coords.slice(-8)) && toModel.length > JSON.stringify(coords).length + 40, `${label}: the analyst gets the example with the note that code read the coordinates`);
  check(!errors.length, `${label}: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
