// Headless browser check of the page when a file it needs doesn't load (1 Dec; found by the cold review of package R).
// 1. One skill file fails: the profile, the chips and the screen still arrive, the person is told which part is
//    missing, and only that skill is lost.
// 2. The asset table fails: there is no screen config, and a study refuses to run, with words, instead of running no
//    checks and writing a record.
// No model call is made. Run: node --import ./scripts/route-local.mjs scripts/browser-loading.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SITE = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-1.082, 53.8988], [-1.078, 53.8988], [-1.078, 53.9012], [-1.082, 53.9012], [-1.082, 53.8988]]] } };
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); };

async function open(blocked, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  let modelCalls = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(?:openfreemap|nominatim|wikidata|overpass|environment\.data\.gov|arcgis|usgs|noaa)/, (r) => r.abort());
  await page.route(/tobler-api.*\/v1\/messages/, (r) => { modelCalls++; r.abort(); });
  // Everything else at tobler-api answers ok, apart from /skills (B3), which route-local's stand-in answers.
  await page.route(/tobler-api(?![^/]*\/skills$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.route(blocked, (r) => r.abort());
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  return { page, errors, modelCalls: () => modelCalls };
}

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  // 1. A skill file that doesn't load.
  {
    const { page, errors } = await open(/skills\/developable-area\/SKILL\.md/, viewport);
    const s = await page.evaluate(() => {
      const h = window.__ws.host;
      return { profile: h.profile()?.id || null, config: h.config()?.id || null, table: Object.keys(h.screening.assetTable()?.assets || {}).length,
        notes: [...document.querySelectorAll("#conversation *")].map((e) => e.textContent).filter((t) => /didn't load/.test(t)).slice(-1)[0] || "",
        chip: document.querySelector(".chip[data-screen]")?.textContent || "", place: h.skillText("place-finding") };
    });
    check(s.profile === "energy", `${label}, a skill file fails: the profile still loads (${s.profile})`);
    check(s.config === "default" && s.table > 5, `${label}, a skill file fails: the screen config and asset table are in (${s.config}, ${s.table} assets)`);
    check(/developable area/.test(s.notes) && /the rest works/.test(s.notes), `${label}, a skill file fails: the person is told which part is missing ("${s.notes.slice(0, 90)}")`);
    check(s.chip.length > 3 && /^\[tobler-skill:place-finding@/.test(s.place), `${label}, a skill file fails: the screen chip and the conversation's skills are there (${s.place})`);
    const lost = await page.evaluate(async (f) => {
      const h = window.__ws.host; const p = h.addPlace({ feature: f, origin: { method: "drawn" } });
      const place = [...window.__ws.places.values()].at(-1);
      const entry = h.profile().skills_offered.find((x) => x.skill === "developable-area");
      try { await h.screening.study(entry, place, {}); return "ran"; } catch (e) { return e.message; }
    }, SITE);
    check(/method hasn't loaded yet/.test(lost), `${label}, a skill file fails: only that study is lost, and says so (${lost.slice(0, 70)})`);
    check(errors.length === 0, `${label}, a skill file fails: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
    await page.screenshot({ path: `/tmp/loading-skill-${label}.png` });
    await page.close();
  }
  // 2. The asset table doesn't load.
  {
    const { page, errors, modelCalls } = await open(/catalogue\/assets\.json/, viewport);
    const out = await page.evaluate(async (f) => {
      const h = window.__ws.host; h.addPlace({ feature: f, origin: { method: "drawn" } });
      const place = [...window.__ws.places.values()].at(-1);
      const tryRun = async (fn) => { try { await fn(); return "ran"; } catch (e) { return e.message; } };
      const study = h.profile().skills_offered.find((x) => x.skill === "contamination-desk-study");
      const budget = h.profile().skills_offered.find((x) => x.kind === "budget");
      return { config: h.config(), study: await tryRun(() => h.screening.study(study, place, {})), budget: await tryRun(() => h.screening.study(budget, place, { asset_type: "solar" })),
        screen: await tryRun(() => h.screening.screen({ asset_type: "solar" }, place)), runs: window.__ws.runs.size, cards: document.querySelectorAll(".run").length };
    }, SITE);
    check(out.config === null, `${label}, no asset table: there is no screen config`);
    check(/haven't loaded yet/.test(out.study), `${label}, no asset table: a study refuses, with words (${out.study.slice(0, 80)})`);
    check(/haven't loaded yet/.test(out.budget), `${label}, no asset table: the developable area refuses too`);
    check(/hasn't loaded yet/.test(out.screen), `${label}, no asset table: a screen refuses, as before`);
    check(out.runs === 0 && out.cards === 0 && modelCalls() === 0, `${label}, no asset table: no run, no card, no model call (${out.runs}, ${out.cards}, ${modelCalls()})`);
    check(errors.length === 0, `${label}, no asset table: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
    await page.close();
  }
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed} passed, ${failed} failed. Screenshots: /tmp/loading-skill-*.png`);
process.exit(failed ? 1 : 0);
