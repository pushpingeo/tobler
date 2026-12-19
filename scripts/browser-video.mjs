// The briefing page (video.html) on the real-run fixtures, desktop and phone. The run is stored in this browser as
// Tobler keeps it, the report's Watch briefing button is pressed, and every scene is drawn at three moments. It checks
// the briefing passes its own check, cards arrive in panel order, labels stay inside the map area and off the panel and
// captions, nothing on the page is a coordinate or a scale, the page fits a phone, and it plays and pauses.
// Screenshots go to /tmp/tobler-video for Claude to look at before Rob. The basemap is blank (no tiles), so this proves
// the page on real geometry, not how the positron basemap looks. No model is called by this page at all.
// Run: node --import ./scripts/route-local.mjs scripts/browser-video.mjs [only-slug] [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { encodeRun, slimRun } from "../js/share.js";

const ONLY = process.argv[2] && !process.argv[2].startsWith("/") ? process.argv[2] : null;
const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname;
const OUT = "/tmp/tobler-video"; mkdirSync(OUT, { recursive: true });
const runs = JSON.parse(readFileSync(ROOT + "test/fixtures/runs/index.json", "utf8")).filter((r) => !ONLY || r.slug === ONLY);
const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }] };
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const putProject = (page, project) => page.evaluate((p) => new Promise((res, rej) => { const rq = indexedDB.open("tobler", 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore("projects", { keyPath: "id" });
  rq.onsuccess = () => { const t = rq.result.transaction("projects", "readwrite"); t.objectStore("projects").put(p); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); };
  rq.onerror = () => rej(rq.error); }), project);

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const run of runs) {
  const record = JSON.parse(readFileSync(ROOT + `test/fixtures/runs/${run.slug}.json`, "utf8"));
  const code = await encodeRun(slimRun(record));
  const pid = `p-fixture-${run.slug}`;
  for (const [label, viewport, touch] of [["desktop", { width: 1400, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
    const tag = `${run.slug} ${label}`;
    const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
    const page = await ctx.newPage();
    const errors = [], outside = [], voiceAsked = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/^https:\/\//, (route) => {
      const u = route.request().url();
      if (u === "https://tiles.openfreemap.org/styles/positron") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(BLANK) });
      // The voice's own host is blocked here (scripts/browser-voice.mjs serves a stand-in): the briefing must play silent.
      if (u.includes("/hosted/voice/")) { voiceAsked.push(u); return route.abort(); }
      outside.push(u); return route.abort();
    });
    await page.goto("http://localhost:8000/report.html");
    await page.waitForFunction(() => window.__report && window.__report.ready, null, { timeout: 60000 });
    await putProject(page, { id: pid, name: run.name, places: [], runs: [record] });

    // From the report: the button is there for a screen and not for an area budget.
    await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}#${code}`);
    await page.waitForFunction(() => window.__report?.ready, null, { timeout: 300000 });
    // Map · Report · Briefing (Rob, 4 Dec): the views of the run, on one row with the actions, inside the screen.
    const btn = await page.evaluate((vw) => { const b = document.querySelector('#views [data-view="briefing"]'); const bar = [...document.querySelectorAll("#views .view, .bar-actions button")].filter((x) => x.getClientRects().length);
      const hiddenShown = [...document.querySelectorAll(".bar [hidden]")].filter((x) => x.getClientRects().length).map((x) => x.id);
      return { hidden: !b, words: b ? b.innerText.trim() : "", views: [...document.querySelectorAll("#views .view")].map((x) => `${x.dataset.view}${x.getAttribute("aria-current") ? "*" : ""}`).join(" "),
        inside: bar.every((x) => x.getBoundingClientRect().right <= vw + 1), rows: (() => { const c = bar.map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }); return Math.max(...c) - Math.min(...c) < 8 ? 1 : 2; })(), hiddenShown }; }, viewport.width);
    check(btn.hiddenShown.length === 0, `${tag}: no hidden button shows in the bar (${btn.hiddenShown.join(", ") || "none"})`);
    if (run.kind !== "ntr-screen") {
      check(btn.hidden && btn.views === "map report*", `${tag}: an area budget's report has Map and Report but no Briefing (${btn.views})`);
      await page.goto(`http://localhost:8000/video.html?u=metric&p=${pid}#${code}`);
      await page.waitForFunction(() => window.__video?.ready, null, { timeout: 60000 });
      const msg = await page.evaluate(() => ({ error: window.__video.error, shown: document.getElementById("status").textContent, frame: document.getElementById("frame").hidden }));
      check(/area budget has no briefing/.test(msg.error || "") && msg.shown === msg.error && msg.frame, `${tag}: opened directly, the page says why there's no briefing (${msg.shown})`);
      await ctx.close(); continue;
    }
    check(btn.views === "map report* briefing" && btn.words === (label === "phone" ? "Brief" : "Briefing") && btn.inside && btn.rows === 1, `${tag}: the report shows Map, Report and Briefing on its one row (${btn.views}; ${btn.words}; rows ${btn.rows}; inside ${btn.inside})`);
    // The run bar (Rob, 4 Dec: "the buttons jump around"): where each shared control sits, to compare on the briefing.
    const where = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#views .view, #series, #copy, #data")].filter((x) => x.getClientRects().length).map((x) => [x.dataset.view || x.id, Math.round(x.getBoundingClientRect().left)])));
    const onReport = await where();
    await page.click('#views [data-view="briefing"]');
    await page.waitForURL(/video\.html/);
    outside.length = 0; // what the report asked for is the report's business
    await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
    const onBriefing = await where();
    // And the map series (Rob, 4 Dec: "the map series should share the same header"): opened from the briefing's bar.
    const back = page.url();
    await page.click("#series");
    await page.waitForURL(/series(\.html)?\?/);
    await page.waitForFunction(() => window.__series?.ready, null, { timeout: 180000 });
    const onSeries = await where();
    const seriesHere = await page.evaluate(() => document.getElementById("series").getAttribute("aria-current") === "page" && !document.querySelector("#views [aria-current]"));
    const seriesErr = await page.evaluate(() => window.__series.error || null);
    const movedS = Object.keys(onReport).filter((k) => onSeries[k] !== onReport[k]);
    check(!movedS.length && seriesHere, `${tag}: the map series has the same bar, nothing moved, Map series marked as the page you're on (${seriesErr ? `series: ${seriesErr}; ` : ""}${movedS.length ? `moved: ${movedS.map((k) => `${k} ${onReport[k]}→${onSeries[k]}`).join(", ")}` : "same places"})`);
    await page.goto(back);
    await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
    const moved = Object.keys(onReport).filter((k) => onBriefing[k] !== onReport[k]);
    check(Object.keys(onReport).length >= 6 && !moved.length && Object.keys(onBriefing).length === Object.keys(onReport).length, `${tag}: the bar's Map, Report, Briefing, Map series, Copy link and Download data stay put between the report and the briefing (${moved.length ? `moved: ${moved.map((k) => `${k} ${onReport[k]}→${onBriefing[k]}`).join(", ")}` : Object.entries(onReport).map(([k, x]) => `${k} ${x}`).join(", ")})`);
    const v = await page.evaluate(() => ({ error: window.__video.error || null, ok: window.__video.check?.ok, problems: window.__video.check?.problems, full: window.__video.full, total: window.__video.total,
      scenes: window.__video.scenes, words: window.__video.briefing?.words, url: location.href, credit: document.getElementById("credit").textContent, basemap: window.__video.basemap }));
    check(!v.error && v.ok === true && v.full === true && /[?&]p=/.test(v.url) && /[?&]u=metric/.test(v.url), `${tag}: the briefing is made from the whole run and passes its own check (${v.error || `${v.scenes?.length} scenes, ${v.words} words, ${Math.round(v.total)} s`})`);
    if (v.error) { await page.screenshot({ path: `${OUT}/${run.slug}-${label}-error.png` }); await ctx.close(); continue; }
    check(v.total >= 45 && v.total <= 181, `${tag}: it runs ${Math.floor(v.total / 60)}:${String(Math.round(v.total % 60)).padStart(2, "0")}`);
    check(v.basemap && /OpenStreetMap contributors/.test(v.credit) && /OpenFreeMap/.test(v.credit), `${tag}: the basemap's credit is on the map (${v.credit})`);

    // Every scene at three moments: early, most of the way through, and its last frame.
    let orderBad = [], labelBad = [], shown = 0, labels = 0, captions = 0;
    for (const s of v.scenes) {
      for (const [name, at] of [["early", s.start + s.lead + 0.5], ["late", s.start + s.dur * 0.8], ["end", s.start + s.dur - 0.05]]) {
        await page.evaluate((t) => window.__video.settle(t), at);
        const f = await page.evaluate(() => {
          const k = document.getElementById("stage").getBoundingClientRect().width / 1920, st = document.getElementById("stage").getBoundingClientRect();
          const box = (e) => { const r = e.getBoundingClientRect(); return [(r.left - st.left) / k, (r.top - st.top) / k, (r.right - st.left) / k, (r.bottom - st.top) / k]; };
          const op = [...document.querySelectorAll("#cards .card")].map((c) => +c.style.opacity);
          const wide = document.getElementById("stage").classList.contains("wide");
          return { op, wide, labs: [...document.querySelectorAll("#labels .lab.free")].filter((l) => +l.style.opacity > 0.5).map((l) => ({ text: l.innerText, box: box(l) })),
            caption: document.querySelector("#caption span").textContent, cardText: [...document.querySelectorAll("#cards .card")].map((c) => c.innerText).join(" | "),
            cardsFit: [...document.querySelectorAll("#cards .card, #cards .more")].every((c) => box(c)[3] <= 1080 - 64 + 1), stageText: document.getElementById("stage").innerText };
        });
        for (let i = 1; i < f.op.length; i++) if (f.op[i] > f.op[i - 1] + 1e-6) orderBad.push(`${s.id} ${name}: card ${i + 1} ahead of card ${i}`);
        if (name === "end" && f.op.some((o) => o < 0.99)) orderBad.push(`${s.id}: a card hadn't arrived by the scene's end`);
        if (!f.cardsFit) orderBad.push(`${s.id}: the cards run under the chapter bar`);
        for (const l of f.labs) { labels++;
          if (l.box[0] < 24 - 1 || l.box[2] > 1920 - 700 - 24 + 1 || l.box[1] < 130 - 1 || l.box[3] > 800 + 1) labelBad.push(`${s.id} ${name}: "${l.text}" at ${l.box.map(Math.round)}`); }
        if (name === "late" && f.caption) captions++;
        if (/-?\d{1,3}\.\d{4,}|°|\b1\s?:\s?\d{3,}\b|\bEPSG\b/.test(f.stageText) || await page.evaluate(() => !!document.querySelector(".maplibregl-ctrl-scale, .maplibregl-ctrl-attrib, .maplibregl-ctrl-group"))) labelBad.push(`${s.id}: a coordinate, a scale or a map control on the stage`);
        if (name === "late") { shown++; await page.evaluate(() => { document.getElementById("start").hidden = true; }); await page.screenshot({ path: `${OUT}/${run.slug}-${label}-${s.id}.png` }); }
      }
    }
    check(!orderBad.length, `${tag}: cards arrive in panel order and all arrive, in every scene${orderBad.length ? ` (${orderBad.slice(0, 3).join("; ")})` : ""}`);
    check(!labelBad.length, `${tag}: ${labels} label sightings, all inside the map area; no coordinate, scale or map control${labelBad.length ? ` (${labelBad.slice(0, 3).join("; ")})` : ""}`);
    check(captions === v.scenes.length, `${tag}: a caption shows in every scene (${captions} of ${v.scenes.length})`);

    // The page itself: fits the screen, text under the stage on a phone, controls big enough, plays and pauses.
    const pg = await page.evaluate((vw) => ({ wide: document.documentElement.scrollWidth > vw + 1, below: getComputedStyle(document.getElementById("below-caption")).display !== "none" && document.getElementById("below-caption").textContent.length > 10,
      belowCards: getComputedStyle(document.getElementById("below-cards")).display !== "none", h: [...document.querySelectorAll("#controls button:not([hidden]), #views .view")].map((b) => Math.round(b.getBoundingClientRect().height)),
      frame: document.getElementById("frame").getBoundingClientRect().width }), viewport.width);
    // Finger-sized on a phone; on a desktop the report's own button size (Rob, 4 Dec: the page matches the report).
    const tall = touch ? 44 : 32;
    check(!pg.wide && pg.h.every((h) => h >= tall), `${tag}: the page fits the screen (stage ${Math.round(pg.frame)} px wide) and its buttons are at least ${tall} px tall (${pg.h.join(", ")})`);
    if (label === "phone") check(pg.below && pg.belowCards, `${tag}: the caption and cards are also under the stage as text`);
    await page.evaluate(() => window.__video.settle(0));
    await page.click("#again");
    await page.waitForTimeout(1500);
    const t1 = await page.evaluate(() => window.__video.time());
    await page.click("#play");
    const t2 = await page.evaluate(() => window.__video.time());
    await page.waitForTimeout(600);
    const t3 = await page.evaluate(() => ({ t: window.__video.time(), play: document.getElementById("play").textContent }));
    check(t1 > 0.8 && Math.abs(t3.t - t2) < 0.01 && t3.play === "Play", `${tag}: it plays (${t1.toFixed(1)} s in 1.5 s) and pauses`);
    // Reduced motion (U1, 19 Dec): the camera cuts and nothing slides; cards and figures only fade.
    {
      const s2 = v.scenes[1] || v.scenes[0];
      const moved = async () => { await page.evaluate((t) => window.__video.settle(t), s2.start + 0.4); return page.evaluate(() => [...document.querySelectorAll("#cards > *, #panel, #full .stat")].filter((e) => e.style.transform && e.style.transform !== "translateX(0px)" && e.style.transform !== "translateY(0px)").length); };
      const before = await moved();
      await page.emulateMedia({ reducedMotion: "reduce" });
      const calm = await moved();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      check(calm === 0, `${tag}: with reduced motion on, nothing on the stage slides (${calm} moving; ${before} without the setting)`);
    }
    if (label === "desktop") {
      // Full screen (Rob, 4 Dec): the button puts the film on the whole screen, letterboxed and centred; a press on the
      // film plays and pauses; the button on the film comes back out, and the page is as it was.
      const before = await page.evaluate(() => document.getElementById("frame").getBoundingClientRect().width);
      const shown = await page.evaluate(() => !document.getElementById("fullscreen").hidden);
      await page.click("#fullscreen");
      await page.waitForFunction(() => document.fullscreenElement?.id === "frame", null, { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(300);
      const fs = await page.evaluate(() => { const r = document.getElementById("stage").getBoundingClientRect();
        return { on: document.fullscreenElement?.id === "frame", w: r.width, h: r.height, l: r.left, t: r.top, vw: innerWidth, vh: innerHeight, exit: !document.getElementById("fs-exit").hidden, label: document.getElementById("fullscreen").textContent }; });
      const fills = Math.abs(fs.w - fs.vw) < 2 || Math.abs(fs.h - fs.vh) < 2;
      const centred = Math.abs(fs.l - (fs.vw - fs.w) / 2) < 2 && Math.abs(fs.t - (fs.vh - fs.h) / 2) < 2;
      await page.screenshot({ path: `${OUT}/${run.slug}-fullscreen.png` });
      const p0 = await page.evaluate(() => document.getElementById("play").textContent);
      await page.mouse.click(fs.vw * 0.3, fs.vh * 0.5);
      const p1 = await page.evaluate(() => document.getElementById("play").textContent);
      await page.mouse.click(fs.vw * 0.3, fs.vh * 0.5);
      const p2 = await page.evaluate(() => document.getElementById("play").textContent);
      await page.click("#fs-exit");
      await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => ({ on: !!document.fullscreenElement, w: document.getElementById("frame").getBoundingClientRect().width, label: document.getElementById("fullscreen").textContent }));
      if (p2 !== p0) await page.click("#play");
      check(shown && fs.on && fills && centred && fs.exit && fs.label === "Exit full screen",
        `${tag}: Full screen fills the screen, centred (stage ${Math.round(fs.w)} × ${Math.round(fs.h)} in ${fs.vw} × ${fs.vh}), with a way out on the film`);
      check(p1 !== p0 && p2 === p0, `${tag}: in full screen a press on the film plays and pauses (${p0} → ${p1} → ${p2})`);
      check(!after.on && Math.abs(after.w - before) < 2 && after.label === "Full screen", `${tag}: leaving full screen puts the page back (stage ${Math.round(after.w)} px, was ${Math.round(before)})`);
    }
    const vs = await page.evaluate(() => ({ text: document.getElementById("voice-state").textContent, failed: window.__video.voice?.failed() }));
    check(vs.failed && /silent with captions/.test(vs.text) && /asktobler\.com/.test(vs.text) && !voiceAsked.some((u) => /model_quantized/.test(u)),
      `${tag}: with the voice's host blocked, it plays silent with captions from the start, says why, and never asks for the model (${vs.text})`);
    check(!errors.length && !outside.length, `${tag}: no page errors, and nothing asked of any outside address but the basemap${errors.length ? ` (${errors[0]})` : ""}${outside.length ? ` (${outside[0]})` : ""}`);
    if (label === "desktop") {
      // Map · Report · Briefing (Rob, 4 Dec). Report keeps the run; Map, with no workspace open, opens the workspace
      // in this tab on the run's project; with the workspace open (the report opened from it), it closes this tab.
      const views = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#views .view")].map((a) => [a.dataset.view, { href: a.href, current: a.getAttribute("aria-current") }])));
      check(/\/report\.html\?u=metric&p=.+#/.test(views.report?.href || "") && views.briefing?.current === "page" && /^http:\/\/localhost:8000\/$/.test(views.map?.href || ""), `${tag}: the briefing's views keep the run (report ${views.report?.href?.slice(22, 60)}…; map ${views.map?.href})`);
      await page.click('#views [data-view="map"]');
      await page.waitForURL((u) => (u.pathname === "/" || u.pathname === "/index.html") && !u.searchParams.has("open"), { timeout: 20000 });
      await page.waitForFunction(() => window.__ws?.host && document.readyState === "complete", null, { timeout: 60000 });
      await page.waitForTimeout(2500);
      const ws = await page.evaluate(() => ({ project: localStorage.getItem("tobler.project"), resume: !!document.querySelector(".msg.resume"), runs: window.__ws.runs?.size ?? null }));
      check(ws.project === pid && !ws.resume, `${tag}: Map with no workspace open opens the workspace on the run's project, without asking (project ${ws.project === pid ? "kept" : ws.project}; resume card ${ws.resume})`);
      const [pop] = await Promise.all([page.waitForEvent("popup"), page.evaluate((u) => { window.open(u, "_blank"); }, `http://localhost:8000/report.html?u=metric&p=${pid}#${code}`)]);
      await pop.waitForFunction(() => window.__report?.ready, null, { timeout: 120000 });
      await pop.waitForTimeout(500);
      const closed = pop.waitForEvent("close", { timeout: 5000 }).then(() => true, () => false);
      await pop.click('#views [data-view="map"]');
      check(await closed, `${tag}: Map on a report opened from the workspace closes the report's tab, back to the workspace`);
    }
    await ctx.close();
  }
}

// Imperial, a shared link (no project), and no basemap: one run each.
{
  const record = JSON.parse(readFileSync(ROOT + "test/fixtures/runs/hackney-warehouse.json", "utf8"));
  const code = await encodeRun(slimRun(record));
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.goto(`http://localhost:8000/video.html?u=imperial#${code}`);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  const scenes = await page.evaluate(() => window.__video.scenes || []);
  const s = scenes.find((x) => x.kind === "findings");
  if (s) await page.evaluate((t) => window.__video.settle(t), s.start + s.dur - 0.1);
  const v = await page.evaluate(() => ({ error: window.__video.error || null, ok: window.__video.check?.ok, full: window.__video.full, basemap: window.__video.basemap, status: document.getElementById("status").textContent,
    credit: document.getElementById("credit").textContent, cards: document.getElementById("cards").innerText, text: window.__video.briefing?.scenes.map((x) => x.text).join(" ") || "" }));
  check(!v.error && v.ok && v.full === false, `shared link: the briefing plays from the link alone (${v.error || "ok"})`);
  check(/\bft\b/.test(v.cards) && !/\bkm\b|\d m\b/.test(v.cards) && /feet from the edge/.test(v.text) && !/metres|kilometres/.test(v.text), `imperial: cards and words are in feet and miles (${v.cards.replace(/\s+/g, " ").slice(0, 90)}…)`);
  check(v.basemap === false && /plain background/.test(v.status) && v.credit === "", `no basemap: it plays on a plain background and says so, with no basemap credit (${v.status})`);
  await page.screenshot({ path: `${OUT}/hackney-imperial-nobasemap.png` });
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
