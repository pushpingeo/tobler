// The card where the AI copies what's printed on a map figure (js/figurecopy.js, js/ws/figurepanel.js; V1, 31 Dec 2026), worked as a person would:
// a yes, a no, a failure, a disagreement, what's typed kept, and a reply that arrives after they've moved on. Desktop and phone. The model and the
// place search are stand-ins (so it proves the page, not the copy: that's tobler-skills eval/figures); the map lines are real, so it needs the
// network. Pictures go to /tmp/tobler-figure-copy/.
//   node --import ./scripts/route-local.mjs scripts/browser-figure-copy.mjs [phone | desktop] [--webkit]
import { mkdirSync } from "node:fs";
import { made, pdf, png, SIZE } from "./figure-made.mjs";
import { launch, openPanel, outline } from "./figure-panel.mjs";

const webkit = process.argv.includes("--webkit"), only = ["phone", "desktop"].find((v) => process.argv.includes(v)), OUT = "/tmp/tobler-figure-copy";
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"} ${what}`); if (!ok) failed++; };
const says = (text, sure = true) => ({ text, sure }), NONE = { scale: null, sheet: null, postcode: null, centre: null, grid_ref: null, bars: [], places: [] };
// The made-up figure is 2,000 pixels wide at 2.4 m each: about 1:16,000 if the picture is an A4 sheet. Its bar is 500 m.
const GOOD = { ...NONE, scale: says("1:16,000 @ A4"), sheet: says("A4"), bars: [{ labels: ["0", "250", "500 m"], unit: "m", sure: true }], places: [says("Newton"), says("Alphabet Farm"), says("Bravo Bridge")] };
// Newton is in two places; the two others are only near the figure. Nobody else's place is called these.
const PLACES = { newton: [["Newton", -73.2, 42.3], ["Newton", -3.612, 55.972]], "alphabet farm": [["Alphabet Farm", -3.62, 55.966]], "bravo bridge": [["Bravo Bridge", -3.63, 55.969]], elsewhere: [["Elsewhere", 5.1, 52.1]] };
const json = (status, body) => ({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" }, body: JSON.stringify(body) });

for (const label of ["desktop", "phone"].filter((l) => !only || l === only)) {
  const { page, errors, close } = await launch({ phone: label === "phone", short: true, webkit }), asked = [], searched = [];
  let answer = GOOD, hold = null, open = 0, most = 0; // hold: a promise the reply waits for
  try {
    await page.route(/\/v1\/figure$/, async (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill(json(204, {}));
      const mine = answer; asked.push(JSON.parse(r.request().postData())); if (hold) await hold;
      await r.fulfill(mine.status ? json(mine.status, mine.body) : json(200, { copy: mine, usage: { input_tokens: 5600, output_tokens: 150 }, skill: "figure-copying@1.0", model: "claude-haiku-5-5" })).catch(() => {});
    });
    await page.route(/photon\.komoot/, async (r) => { most = Math.max(most, ++open); const u = new URL(r.request().url()), q = u.searchParams.get("q").toLowerCase(); searched.push(u); await new Promise((ok) => setTimeout(ok, 60)); open--;
      await r.fulfill(json(200, { features: (PLACES[q] || []).map(([name, lon, lat], i) => ({ geometry: { type: "Point", coordinates: [lon, lat] }, properties: { name, osm_type: "N", osm_id: i + 1, osm_value: "hamlet", county: "Lothian" } })) })); });
    await page.route(/nominatim/, (r) => r.abort());
    const F = await made(page), q = (s) => `#figure ${s}`, txt = (s) => page.textContent(q(s)), val = (s) => page.inputValue(s), seen = (s) => page.locator(q(s)).isVisible(), line = (f) => txt(`.fig-said[data-for="${f}"]`);
    const said = (s, re, ms = 20000) => page.waitForFunction(([s, src]) => new RegExp(src).test(document.querySelector(s).textContent), [q(s), re.source], { timeout: ms }).then(() => true, () => false);
    const give = async (file) => { if (await page.locator("#figure").isVisible().catch(() => false)) await page.click(q('[data-op="close"]')); await openPanel(page); await page.setInputFiles(q('input[type="file"]'), file); await said(".fig-hint", /to look closer/); };
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#figure *")].every((e) => !e.offsetParent || e.closest(".fig-view") || e.getBoundingClientRect().right <= innerWidth + 1));
    const shot = async (name, at = ".fig-copy") => { await page.locator(q(at)).scrollIntoViewIfNeeded(); await page.waitForTimeout(150); await page.screenshot({ path: `${OUT}/${label}-${name}.png` }); };
    const read = () => page.click(q('[data-op="read"]')), done = () => said(".fig-copy-said", /Filled in below from/), full = () => png("figure.png", F.full);
    const later = () => { let go; hold = new Promise((ok) => { go = ok; }); return () => { hold = null; go(); return page.waitForTimeout(700); }; };

    // the start: the words about where it goes
    await openPanel(page); check(/only sent anywhere if you ask the AI to read it, and it's never saved/.test(await txt(".fig-start")), `${label}: the panel says when it's sent anywhere`);
    // a yes
    await give(full());
    check(await seen('[data-op="read"]') && /One picture of this page goes to Anthropic's AI, through Tobler's server/.test(await txt(".fig-copy")) && /OpenStreetMap's place search/.test(await txt(".fig-copy")), `${label}: it asks first, and says what goes where`);
    const inView = await page.evaluate(() => { const p = document.querySelector("#figure").getBoundingClientRect(), b = document.querySelector('#figure [data-op="read"]').getBoundingClientRect(); return [Math.round(b.bottom), Math.round(p.bottom), b.top >= p.top && b.bottom <= p.bottom && b.bottom <= innerHeight]; });
    check(inView[2], `${label}: its buttons are in view without scrolling (${inView[0]} of ${inView[1]})`);
    check(asked.length === 0 && searched.length === 0, `${label}: nothing is sent before the yes`); check(await wide(), `${label}: nothing runs off the side`); await shot("1-ask");
    await read(); check(await done(), `${label}: it's read`);
    check(asked.length === 1 && Object.keys(asked[0]).join() === "picture" && asked[0].picture.startsWith("/9j/"), `${label}: one JPEG was sent, and nothing with it (${Math.round(asked[0]?.picture.length * 0.75 / 1000)} kB)`);
    check((await val("#fig-scale")) === "16,000" && (await val("#fig-sheet")) === "A4" && (await val("#fig-bar")) === "500 m", `${label}: the boxes are filled`);
    check(/agrees with the scale bar/.test(await line("scale")) && /agrees with the printed scale/.test(await line("bar")) && /agrees with the scale bar/.test(await line("paper")), `${label}: each says how far it was checked (${await line("scale")})`);
    check(/3 names on the figure agree/.test(await txt(".fig-place-said")) && /Lothian/.test(await val("#fig-place")), `${label}: and where it is, by the names that lie together (${await txt(".fig-place-said")})`);
    check(searched.length === 3 && most === 1 && searched.every((u) => !u.searchParams.has("lon") && !u.searchParams.has("location_bias_scale")), `${label}: names were looked up one at a time, with no pull towards the map`);
    check(!(await page.isDisabled(q('[data-op="place"]'))) && !(await seen(".fig-placed")), `${label}: it's ready to place, and isn't placed by itself`); check(await wide(), `${label}: still nothing off the side`); await shot("2-filled"); await shot("2-filled-scale", "#fig-scale");
    // placed and drawn over: the site keeps the copy, and nothing else does
    await page.click(q('[data-op="place"]')); await page.locator(q(".fig-placed")).waitFor({ timeout: 240000 });
    if (await seen('[data-op="accept"]')) await page.click(q('[data-op="accept"]'));
    await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copied = t; }; }); await page.locator(q('[data-op="copy"]')).evaluate((b) => b.click()); await page.waitForTimeout(200);
    check(/copied by the AI: .*1:16,000 @ A4/.test(await page.evaluate(() => window.__copied)), `${label}: the details to copy say what was copied`);
    await page.click(q('[data-op="draw"]'));
    const c = await page.evaluate(() => { const m = window.__ws.map, w = m.getCanvas().getBoundingClientRect(), f = document.querySelector("#figure"); m.jumpTo({ center: f.whereIs(0.4, 0.5), zoom: innerWidth < 720 ? 13 : 13.5 }); return [[0.35, 0.45], [0.42, 0.45], [0.42, 0.52]].map(([x, y]) => { const p = m.project(f.whereIs(x, y)); return [w.left + p.x, w.top + p.y]; }); });
    if (label === "desktop") {
      for (const [x, y] of [...c, c[0]]) { await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(350); } await page.waitForTimeout(800);
      const site = await outline(page), r = site?.origin?.figure?.copied;
      check(r?.fields.scale.copied === "1:16,000 @ A4" && r.fields.scale.checked === "the scale bar" && r.fields.bar.used === "500 m" && r.with === "figure-copying@1.0" && r.model === "claude-haiku-5-5", `${label}: the site records what was copied, used and checked, and by what (${JSON.stringify(r?.fields.scale)})`);
      check(!/9j\/|base64|data:image/.test(JSON.stringify(site)), `${label}: and holds no picture`);
    } else await page.click(q('[data-op="close"]'));
    const store = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })); check(!/\/9j\/|data:image/.test(store), `${label}: the browser kept no picture`);

    // a no
    let n = asked.length; await give(full()); await page.click(q('[data-op="read-no"]')); check(!(await seen(".fig-copy")) && asked.length === n && (await page.evaluate(() => document.activeElement?.id)) === "fig-place", `${label}: a no puts the form as it was, and sends nothing`);
    await page.fill("#fig-place", "55.973, -3.611"); await page.fill("#fig-bar", "500 m"); check(await said(".fig-bar-said", /Found the bar/) && !(await page.isDisabled(q('[data-op="place"]'))) && (await line("bar")) === "", `${label}: and it can be filled in by hand`);
    // a failure, then a limit, then another try
    answer = { status: 502, body: { message: "The figure couldn't be read." } }; await give(full()); await read(); check(await said(".fig-copy-said", /^It couldn't be read\. Fill it in below\.$/) && (await txt('[data-op="read"]')) === "Try again", `${label}: a failure is said, and it can be tried again`); await shot("3-failed");
    answer = { status: 429, body: { code: "figures_daily", message: "You've had 30 figures read today, which is the most in a day. It resets at midnight UTC." } }; await read(); check(await said(".fig-copy-said", /30 figures read today/), `${label}: a limit says which`);
    answer = GOOD; await read(); check(await done() && (await val("#fig-scale")) === "16,000", `${label}: and the next try fills it in`);
    answer = NONE; await give(full()); await read(); check(await said(".fig-copy-said", /Nothing I could read/), `${label}: nothing printed on it is said as that`);
    // a disagreement
    answer = { ...GOOD, scale: says("1:20,000"), places: [says("Elsewhere")] }; await give(full()); await read(); await done();
    check(/don't agree: .*the scale printed on it is 1:20,000/.test(await txt(".fig-bar-said")) && !(await page.locator(q(".fig-ask .on")).count()) && await page.isDisabled(q('[data-op="place"]')), `${label}: a bar and a scale that differ are asked about, with nothing chosen`);
    check(/not checked/.test(await line("scale")) && /not checked/.test(await line("bar")), `${label}: and neither says it was checked`);
    check(/nothing backs it up/.test(await txt(".fig-place-said")) && (await page.locator(q(".fig-found button")).count()) === 1 && (await val("#fig-place")) === "", `${label}: one name alone is offered, never taken`); await shot("4-disagree", "#fig-scale"); await shot("4-disagree-place", "#fig-place");
    await page.locator(q(".fig-found button")).first().click(); await page.locator(q(".fig-ask button"), { hasText: "The bar" }).click(); check(!(await page.isDisabled(q('[data-op="place"]'))) && /You picked it/.test(await txt(".fig-place-said")), `${label}: the person says which, and picks the place`);
    // two bare numbers: the country is asked for, offered from the map, and nothing is read by a guess
    await page.evaluate(() => window.__ws.map.jumpTo({ center: [4.9, 52.3], zoom: 8 })); answer = { ...GOOD, places: [], centre: says("121000, 487000") }; await give(full());
    check(await page.waitForFunction(() => /^Netherlands\?$/.test(document.querySelector('#figure [data-op="suggested"]').textContent), null, { timeout: 15000 }).then(() => true, () => false) && (await val("#fig-country")) === "" && /^Within a mile/.test(await txt(".fig-place-said")), `${label}: the country is asked for, with one offered from the map and none chosen, and nothing left over from the last figure`); await shot("6-country", ".fig-where-in");
    await read(); await done(); check((await val("#fig-place")) === "" && /two numbers \(121000, 487000\).*Choose it above/.test(await txt(".fig-place-said")), `${label}: two numbers wait for the country (${await txt(".fig-place-said")})`); await shot("6-country-needed", "#fig-place");
    await page.selectOption("#fig-country", "gb"); check(await said(".fig-place-said", /aren't in Great Britain/) && (await val("#fig-place")) === "", `${label}: the wrong country is caught (${await txt(".fig-place-said")})`);
    await page.selectOption("#fig-country", "nl"); check(await said(".fig-place-said", /read as the Dutch RD grid/) && (await val("#fig-place")) === "121000, 487000", `${label}: the right one is read (${await txt(".fig-place-said")})`);
    // what's typed wins, before and after
    answer = GOOD; await give(full()); let go = later(); await read(); await page.fill("#fig-scale", "18000"); await page.fill("#fig-place", "55.9, -3.5"); await go(); await done();
    check((await val("#fig-scale")) === "18000" && (await val("#fig-place")) === "55.9, -3.5" && (await val("#fig-bar")) === "500 m" && (await line("scale")) === "" && searched.length > 0, `${label}: what was typed while it was read is kept, and the rest is filled in`); await shot("5-typed", "#fig-scale");
    await give(full()); await read(); await done(); await page.fill("#fig-scale", "12500"); check((await line("scale")) === "" && /don't agree.*you gave 1:12,500/.test(await txt(".fig-bar-said")), `${label}: a copied value can be changed, and stops being called copied`);
    // a reply that comes too late
    n = searched.length; await give(full()); go = later(); await read(); await page.click(q('[data-op="close"]')); await give(png("other.png", F.nobar)); await go();
    check((await val("#fig-scale")) === "" && (await val("#fig-bar")) === "" && await seen('[data-op="read"]') && searched.length === n, `${label}: closed before the reply came: it doesn't land on the next figure`);
    const two = await pdf(F, [["Scale 1:25,000 @ A4"], ["Sheet 2"]]); answer = { ...GOOD, scale: says("1:25,000"), sheet: says("A4"), bars: [] };
    await give(two); go = later(); await read(); await page.click(q('[data-op="next"]')); await said(".fig-page", /Page 2/); await go(); await said(".fig-hint", /to look closer/);
    check((await val("#fig-scale")) === "" && (await val("#fig-place")) === "" && await seen('[data-op="read"]'), `${label}: another page before the reply came: it's dropped, and that page asks for itself`);
    answer = GOOD; await give(full()); go = later(); await read(); await page.click(q('.fig-tools [data-op="turn"]')); await go(); await done(); check((await val("#fig-scale")) === "16,000", `${label}: turned while it was read: kept, as the page is the same`);
    await give(full()); await page.fill("#fig-place", "55.973, -3.611"); await page.fill("#fig-bar", "500 m"); await said(".fig-bar-said", /Found the bar/); answer = { ...GOOD, scale: says("1:50,000") }; go = later(); await read(); await page.click(q('[data-op="place"]')); await go(); await page.locator(q(".fig-placed")).waitFor({ timeout: 240000 });
    await page.locator(q('[data-op="copy"]')).evaluate((b) => b.click()); await page.waitForTimeout(200); const d = await page.evaluate(() => window.__copied); check(/"scale":null/.test(d) && !/copied by the AI|50,000/.test(d), `${label}: placing had begun: the late copy changes nothing`); await page.click(q('[data-op="close"]'));
    // a PDF's own words
    if (label === "desktop") {
      const paper = Math.max(...SIZE) * F.m / 25000 * 1000; answer = { ...GOOD, scale: says("1:25,000"), sheet: null, bars: [], places: [] };
      const pdfSays = async (words) => { await give(await pdf(F, [words])); await read(); await done(); return line("scale"); };
      const odd = await pdfSays(["Scale 1:25,000 @ A4"]), twoScales = await pdfSays(["Scale 1:25,000", "Key plan 1:250,000"]), other = await pdfSays(["Scale 1:50,000"]);
      check(/not checked: compare/.test(odd), `desktop: a PDF whose page isn't the paper it says (${Math.round(paper)} mm wide) confirms nothing`); check(/not checked: compare/.test(twoScales), "desktop: nor does one with two scales"); check(/doesn't have this/.test(other), `desktop: a scale the page's text doesn't have is said (${other})`);
      await page.click(q('[data-op="close"]'));
    }
    check(!errors.length, `${label}: no page errors ${errors.join("; ")}`);
  } catch (e) { check(false, `${label}: ${e.stack}`); await page.screenshot({ path: `${OUT}/${label}-failed.png` }); }
  await close();
}
console.log(failed ? `${failed} FAILED` : "PASS browser-figure-copy"); process.exit(failed ? 1 : 0);
