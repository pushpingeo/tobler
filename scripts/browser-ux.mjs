// Headless browser check of three UX points from Rob (20 Nov): a dropped point is named after the settlement it's
// near and can be renamed on its card; screening a place with no asset type asks with quick picks first; and at the
// end of a turn its first result sits at the top of the conversation. Desktop and phone. Model scripted, no cost.
// Run: python3 -m http.server 8000 (in the repo), then node scripts/browser-ux.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const msg = (content, stop = "end_turn") => ({ id: "m", type: "message", role: "assistant", stop_reason: stop, content, usage: { input_tokens: 1, output_tokens: 1 } });
const LONG = Array.from({ length: 14 }, (_, i) => `Paragraph ${i + 1}: a long answer that runs well past the height of the panel, so the start would be lost if the panel jumped to the bottom.`).join("\n\n");

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/openfreemap|wikidata|overpass|nominatim\.openstreetmap\.org\/search/, (r) => r.abort());
  await page.route(/nominatim\.openstreetmap\.org\/reverse/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ address: { town: "Linlithgow", county: "West Lothian" } }) }));
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  const sent = [], queue = [];
  await page.route(/tobler-api.*\/v1\/messages/, (r) => {
    sent.push(JSON.parse(r.request().postData()));
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(queue.shift() || msg([{ type: "text", text: "Done." }])) });
  });
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(1000);
  const openPanel = () => page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));

  // Drop a point with the drawing tools: it's named after the settlement it's near.
  await page.click("#drawbtn");
  await page.click('#tools [data-mode="point"]');
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.add("collapsed"));
  // On Linlithgow, where the faked address lookup says it is (8 Dec: a fixed corner of the screen was Siberia on the
  // old world view and became the North Sea once the map opened on the UK).
  const mapBox = await page.evaluate(() => { const ws = window.__ws; const p = ws.map.project([-3.6, 55.975]); const r = ws.map.getCanvas().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; });
  await page.mouse.click(mapBox.x, mapBox.y);
  await page.waitForFunction(() => /near Linlithgow/.test(document.querySelector(".shape h2 .name")?.textContent || ""), null, { timeout: 8000 }).catch(() => {});
  await openPanel();
  const name1 = await page.evaluate(() => document.querySelector(".shape h2 .name")?.textContent);
  check(name1 === "Point near Linlithgow", `${label}: a dropped point is named after the settlement it's near (${name1})`);

  // Rename it on the card: tap the name, type, Enter. Old names still find the place.
  await page.click(".shape h2 .name");
  await page.fill(".shape h2 input.rename", "Kettlestoun site");
  await page.press(".shape h2 input.rename", "Enter");
  const ren = await page.evaluate(() => ({ name: document.querySelector(".shape h2 .name").textContent, box: !!document.querySelector(".shape h2 input.rename"),
    byOld: window.__ws.host.findPlace("Point near Linlithgow")?.name, byCount: window.__ws.host.findPlace("Point 1")?.name,
    history: document.querySelector(".shape .history").textContent }));
  check(ren.name === "Kettlestoun site" && !ren.box && ren.byOld === "Kettlestoun site" && ren.byCount === "Kettlestoun site" && /renamed from Point near Linlithgow to Kettlestoun site \(by you\)/.test(ren.history),
    `${label}: renamed on the card; old names still find it; the edit is in its history`);
  await page.click(".shape h2 .name");
  await page.fill(".shape h2 input.rename", "Something else");
  await page.press(".shape h2 input.rename", "Escape");
  check(await page.evaluate(() => document.querySelector(".shape h2 .name").textContent) === "Kettlestoun site", `${label}: Escape cancels a rename`);

  // The screen chip brings up the plan (1 Dec): the site, what's planned (not said, so the picks: land picks, More…, a
  // general screen) and what will run. A pick screens at once, from the page.
  await page.click(".chip[data-screen]");
  await page.waitForSelector(".plan-card.asset-pick .picks");
  const planCard = await page.evaluate(() => { const c = document.querySelector(".plan-card"); return { title: c.querySelector(".ptitle").textContent, lines: Object.fromEntries([...c.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling.textContent])), buttons: [...c.querySelectorAll(".plan-acts button")].map((b) => b.textContent),
    limit: c.querySelector(".plan-limit")?.textContent || "",
    placeAsks: document.querySelector(".shape [data-op=\"accept\"]").checkVisibility() }; });
  check(/^Not built for housing and some other kinds yet/.test(planCard.limit), `${label}: what it isn't built for is said before the run (${planCard.limit})`);
  check(planCard.title === "Ready to screen Kettlestoun site" && /^Kettlestoun site, drawn on the map, a point\. It's a point, so a small area round it is treated as a search area/.test(planCard.lines.Site) && planCard.lines.Planned === "not said."
    && /^A constraints screening: \d+ checks against public data\. Each looks out its own distance from the site's edge: /.test(planCard.lines["What happens"]),
    `${label}: the plan says the site, that what's planned wasn't said, and what will run (${JSON.stringify(planCard.lines).slice(0, 260)})`);
  check(planCard.buttons.join("|") === "Run a general screening|Change how far" && !planCard.placeAsks, `${label}: one button to go; the place card doesn't ask as well (${planCard.buttons.join(", ")})`);
  // U6 (Polish, 19 Dec): the drawing hint isn't on the map while the plan card asks, even with a drawing tool still on.
  const hintNow = await page.evaluate(() => { const h = document.getElementById("hint"); const was = h.hidden; h.hidden = false; const shown = getComputedStyle(h).display !== "none"; h.hidden = was; return shown; });
  check(!hintNow, `${label}: the drawing hint gives way while the plan card asks (${hintNow ? "would show" : "hidden"})`);
  const picks = await page.evaluate(() => [...document.querySelectorAll(".asset-pick .picks button")].map((b) => b.textContent));
  check(picks.slice(0, 6).join("|") === "Solar farm|Onshore wind|Housing|Oil and gas|Mine|Pipeline or cable" && picks.at(-1) === "More…" && !picks.includes("Just a general screen"),
    `${label}: what's planned? land picks and More…; the general screen is the card's own button (${picks.join(", ")})`);
  check(sent.length === 0, `${label}: asking costs no model call`);
  await page.click(".asset-pick .more");
  const all = await page.evaluate(() => [...document.querySelectorAll(".asset-pick .picks button")].map((b) => b.textContent));
  check(all.includes("Hydro") && all.includes("Road or rail") && !all.includes("Offshore wind") && !all.includes("More…") && all.at(-1) === "Seismic survey", `${label}: More… shows the rest for the setting (${all.slice(-3).join(", ")})`);
  await page.locator(".plan-card").screenshot({ path: `/tmp/ux-${label}-plan.png` });
  const before = sent.length;
  await page.click('.asset-pick button:text-is("Onshore wind")');
  await page.waitForSelector(".run", { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => !document.getElementById("ask").classList.contains("busy"), null, { timeout: 60000 });
  await page.waitForTimeout(900);
  const turn = await page.evaluate(() => ({ said: [...document.querySelectorAll(".msg.user")].at(-1)?.textContent, done: document.querySelector(".asset-pick").classList.contains("done"),
    folded: !document.querySelector(".plan-card details").open, state: document.querySelector(".plan-card .state").textContent,
    asset: [...window.__ws.runs.values()].at(-1)?.record?.tobler_run?.inputs?.asset_type }));
  check(turn.said === "Screen Kettlestoun site as an onshore wind site." && turn.done, `${label}: a tap sends the request in plain words ("${turn.said}")`);
  check(turn.asset === "wind-onshore" && sent.slice(before).every((b) => !(b.tools || []).length), `${label}: the pick runs the screen from the page as onshore wind, with no conversation call (${turn.asset}; ${sent.length - before} calls, all the sealed run's)`);
  check(turn.folded && turn.state === "screened as onshore wind", `${label}: the answered plan folds to one line (${turn.state})`);
  // Cards fold to their header and one line and open again (1 Dec; 2 Dec: the whole header is the control, and a
  // place's card folds on its own once it has a run).
  const folds = await page.evaluate(() => {
    const out = {};
    for (const [k, sel] of [["run", ".run"], ["place", ".shape"]]) {
      const c = document.querySelector(sel), b = c.querySelector('header [data-op="fold"]'), h = c.querySelector("header h2");
      const was = c.classList.contains("folded");
      if (was) b.click();
      const tall = c.getBoundingClientRect().height;
      b.click();
      const shown = [...c.children].filter((e) => getComputedStyle(e).display !== "none").map((e) => e.tagName);
      out[k] = { was, folded: c.classList.contains("folded"), shown: shown.join(","), line: c.querySelector(":scope > .fold-line, :scope > .summary")?.textContent || "", shorter: c.getBoundingClientRect().height < tall / 2 || tall < 120, label: b.getAttribute("aria-label"), expanded: b.getAttribute("aria-expanded"),
        chevron: !!b.querySelector(".chev"), size: Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height)) };
      // The header itself opens it again (not only the small button).
      (k === "run" ? h : c.querySelector("header")).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      out[k].open = !c.classList.contains("folded") && Math.abs(c.getBoundingClientRect().height - tall) < 2;
      if (was) b.click();
    }
    return out;
  });
  check(folds.run.folded && folds.run.shown === "HEADER,P" && folds.run.line.length > 20 && folds.run.shorter && folds.run.label === "Open this card" && folds.run.expanded === "false" && folds.run.open && folds.run.chevron, `${label}: a run card folds to its header and headline, and a tap on the header opens it (${JSON.stringify(folds.run)})`);
  check(folds.place.was && folds.place.folded && folds.place.shown === "HEADER,P" && folds.place.open, `${label}: a place card folds on its own once it has a run, keeps its summary, and opens again (${JSON.stringify(folds.place)})`);
  check(label !== "phone" || (folds.run.size >= 44 && folds.place.size >= 44), `${label}: the fold control is at least 44 px on a phone (${folds.run.size}, ${folds.place.size})`);
  await page.evaluate(() => document.querySelector('.run header [data-op="fold"]').click());
  await page.locator("#conversation").screenshot({ path: `/tmp/ux-${label}-folded.png` });
  await page.evaluate(() => document.querySelector('.run header [data-op="fold"]').click());
  // A long answer, typed for.
  queue.push(msg([{ type: "text", text: LONG }]));
  await page.fill("#say", "tell me about the site");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.getElementById("ask").classList.contains("busy"), null, { timeout: 10000 });
  await page.waitForTimeout(2500); // a smooth scroll past the run card

  // The long answer starts at the top of the conversation, not scrolled away.
  const pos = await page.evaluate(() => {
    const conv = document.getElementById("conversation");
    const first = [...document.querySelectorAll(".msg.user")].at(-1).nextElementSibling;
    const off = first.getBoundingClientRect().top - conv.getBoundingClientRect().top;
    return { off: Math.round(off), scrolled: conv.scrollTop > 0, bottom: conv.scrollHeight - conv.scrollTop - conv.clientHeight };
  });
  check(pos.off >= -2 && pos.off <= 20 && pos.bottom > 50, `${label}: the turn's first result sits at the top of the conversation (offset ${pos.off} px, ${pos.bottom} px below)`);

  // Typed, with the analyst asking: the tool shows the same buttons.
  // The model's own line, written in the same step as the call, is the reply; the turn ends in code with no second call.
  queue.push(msg([{ type: "text", text: "Happy to. What's planned there?" }, { type: "tool_use", id: "t1", name: "ask_asset_type", input: { place: "Kettlestoun site" } }], "tool_use"));
  await page.fill("#say", "screen it");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.getElementById("ask").classList.contains("busy"), null, { timeout: 10000 });
  check(await page.evaluate(() => document.querySelectorAll(".asset-pick:not(.done)").length === 1), `${label}: the analyst's ask_asset_type shows the buttons`);
  check(queue.length === 0 && await page.evaluate(() => /^Happy to\. What's planned there\?/.test([...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "")), `${label}: the turn ends at the buttons, with the model's own line`);
  // A short turn that fits stays at the bottom, as before.
  queue.push(msg([{ type: "text", text: "Fine." }]));
  await page.click('.asset-pick:not(.done) button.general');
  await page.waitForFunction(() => !document.getElementById("ask").classList.contains("busy"), null, { timeout: 10000 });
  await page.waitForTimeout(900);
  const general = JSON.stringify(sent.at(-1)?.messages?.at(-1)?.content || "");
  check(/asset_type \\"other\\"/.test(general), `${label}: a general screen tells the analyst asset_type other`);
  const end = await page.evaluate(() => { const c = document.getElementById("conversation"); return Math.round(c.scrollHeight - c.scrollTop - c.clientHeight); });
  check(end <= 4, `${label}: a short turn that fits ends at the bottom (${end} px left)`);
  await page.screenshot({ path: `/tmp/ux-${label}.png` });
  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
