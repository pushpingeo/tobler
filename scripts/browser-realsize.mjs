// Three sites, each with a made-up analysis the size of a real one (about 10 MB, an outline of 1,300 corners), on a signed-in
// phone-sized page: how long the page freezes, and what it goes on holding (H36, 26 Dec; the findings: the claude.ai
// project's claude/memory-pass-2026-12-26.md). The other checks' analyses are 0.04 to 1.8 MB, so a half-minute freeze and a
// memory leak passed them all.
//   1. Opening the page, Report, Figures and Briefing, going back to the map, and showing another site: the longest single
//      freeze in each (the browser's own "long task" record, the tabs' pages included).
//   2. Script memory after a forced clean-up: three sites open, the same after the tabs have been opened and left, and one
//      site left open after two are closed.
//   3. Nothing is lost on the way: every site keeps its analysis, each opens on the map with all its findings, and the
//      account's copies are what they were.
// The limits, and why: LIMITS below. Accounts are tobler-web's own code on an in-memory store; the model, atlas and basemap
// are refused or faked, so drawing a real basemap isn't in the times. Headless Chrome with software graphics: neither the
// times nor the memory are a phone's. It says whether Tobler got slower or heavier, not how it feels in the hand.
// Run it alone: a busy machine lengthens a freeze.
// Run: node --import ./scripts/route-local.mjs scripts/browser-realsize.mjs [chrome path]   (TOBLER_DIST=1: the built pages)
//      --runs=3 repeats it and prints each figure's range; --measure prints figures without judging them.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync, appendFileSync } from "node:fs";
import { extname } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { headersFor } from "./web-headers.mjs";
import * as M from "../js/measure.js";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handlePlaces, putPlace, putRun } from "../web/accounts/places.mjs";
import { handleProjects, putWorkingSet } from "../web/accounts/projects.mjs";
import { realSizeRecord, realSizeSite } from "../test/fixtures/realsize-record.mjs";

const flag = (k, d = null) => { const a = process.argv.find((x) => x === `--${k}` || x.startsWith(`--${k}=`)); return a ? a.split("=")[1] ?? true : d; };
const CHROME = process.argv.slice(2).find((a) => !a.startsWith("--")) || "/usr/bin/google-chrome";
const RUNS = Number(flag("runs", 1)), JUDGE = !flag("measure"), OUT = flag("out");
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, ""), SERVED = process.env.TOBLER_DIST ? `${ROOT}/web/dist` : ROOT;
const BASE = "https://beta.asktobler.com", N = 3;

// Set 26 Dec from what each thing should cost, not from what a fix happened to reach. One site's rings took 3.2 s where these
// were set, and nothing should pay for them twice:
//   - a page that draws the site for the first time: the rings once, and as long again for everything else;
//   - another site shown for the first time: the same rings and a little drawing; one seen before: no rings, so a second.
// An empty page holds about 13 MB, and one of these analyses about 25. So with three sites open, the one on show and room for
// the others' outlines and cards; opening and leaving the tabs adds next to nothing; closing sites gives theirs back.
const LIMITS = {
  "freeze: opening the page": 6.5, "freeze: opening Report": 6.5, "freeze: opening Figures": 6.5, "freeze: opening Briefing": 2,
  "freeze: showing another site": 5, "freeze: showing a site seen before": 1, // seconds
  "held: three sites open": 70, "held: back on the map after the tabs": 75, "held: two of the three closed": 50, // MB
};
// Over its limit today for a fault that's listed and being fixed (H36): said, and not a failure. Taken off as each is fixed,
// and one that's back within its limit fails the check until it is.
const KNOWN = new Set([]);

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm" };
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (i) => new Date(Date.UTC(2026, 11, 20, 10, i)).toISOString();
const STYLE = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f2" } }] };
const results = [], figures = {};
const check = (ok, what) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };

// How fast this machine is: one site's ten rings, which took about 3.2 s in Node where the limits were set. A slower machine
// is allowed more time in proportion; a faster one isn't held to less.
const speed = () => { const t = performance.now(); for (const km of [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 45]) M.buffer(realSizeSite(0), km, { steps: 32 }); return performance.now() - t; };
speed();
const slower = Math.max(1, speed() / 3200);
console.log(`(this machine: ${slower.toFixed(2)} times as slow as where the limits were set)`);

const recs = Array.from({ length: N }, (_, i) => JSON.stringify(realSizeRecord({ i, placeId: uuid(i + 1), at: at(i) })));
console.log(`(analyses of ${recs.map((r) => `${(r.length / 1e6).toFixed(1)} MB`).join(", ")})`);

async function once() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync(`${ROOT}/web/accounts/schema.sql`, "utf8"));
  const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
  const objects = new Map();
  const bucket = { get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null), head: async (k) => (objects.has(k) ? {} : null), put: async (k, v) => { objects.set(k, String(v)); }, delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
  const uid = "u_realsize".padEnd(24, "0"), token = createHash("sha256").update("realsize").digest("base64url").slice(0, 43), subject = `user:${uid}`, now = new Date().toISOString();
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(uid, "realsize@example.com", now);
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(createHash("sha256").update(token).digest("hex"), uid, now, new Date(Date.now() + 864e5).toISOString());
  for (let i = 0; i < N; i++) {
    const body = { id: uuid(i + 1), name: `Site ${i + 1}`, alias: `Area ${i + 1}`, kind: "Area", feature: realSizeSite(i), status: "accepted", origin: { method: "drawn" }, edits: [], runs: [] };
    await putPlace({ db, bucket }, subject, body.id, { version: 0, body });
    const { hash } = await putRun({ db, bucket }, subject, body.id, recs[i]);
    await putPlace({ db, bucket }, subject, body.id, { version: 1, body: { ...body, runs: [hash] } });
  }
  await putWorkingSet({ db }, subject, [3, 2, 1].map(uuid));
  const keptBefore = [...objects.keys()].filter((k) => /\/runs\//.test(k)).sort().join();

  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--enable-precise-memory-info"] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    try { localStorage.setItem("tobler.shareSessions", "no"); } catch { /* a page with no storage */ }
    if (window !== top) return; // the page's own record holds its frames' too
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true });
  });
  await ctx.route(/^https?:\/\/(?!beta\.asktobler\.com|localhost)/, (r) => {
    const u = r.request().url(), ok = (body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body });
    if (/openfreemap\.org\/styles\//.test(u)) return ok(JSON.stringify(STYLE));
    if (/tobler-api[^/]*\/skills$/.test(u)) return readFile(`${ROOT}/test/fixtures/skills-manifest.json`, "utf8").then(ok);
    return r.abort();
  });
  const own = async (route, handler) => {
    const q = route.request();
    const res = await handler(new Request(q.url(), { method: q.method(), headers: new Headers(await q.allHeaders()), body: ["GET", "HEAD"].includes(q.method()) ? undefined : q.postDataBuffer() }));
    return route.fulfill({ status: res.status, headers: { "content-type": "application/json" }, body: Buffer.from(await res.arrayBuffer()) });
  };
  let writes = 0;
  await ctx.route(`${BASE}/**`, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/auth/")) return own(route, (q) => handleAuth(q, { db, mailer: null, limiter: null, now: Date.now() }));
    if (/^\/places(\/|$)/.test(u.pathname)) { if (/\/runs/.test(u.pathname) && route.request().method() !== "GET") writes++; return own(route, (q) => handlePlaces(q, { db, bucket })); }
    if (u.pathname === "/working-set" || u.pathname.startsWith("/projects")) return own(route, (q) => handleProjects(q, { db, bucket }));
    if (u.pathname === "/logs") return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    if (u.pathname.startsWith("/runs")) return route.fulfill({ status: 503, body: "no" }); // short links: not what's measured
    let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
    try { return await route.fulfill({ status: 200, body: await readFile(SERVED + p), contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) }); }
    catch { return route.fulfill({ status: 404, body: "not found" }); }
  });
  await ctx.addCookies([{ name: COOKIE, value: token, url: BASE, httpOnly: true, secure: true, sameSite: "Lax" }]);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("crash", () => errors.push("the page crashed"));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  const got = {};
  const note = (k, v, unit) => { got[k] = v; (figures[k] ||= []).push(v); console.log(`  ${k}: ${v} ${unit}`); };
  const quiet = async () => { // no long task for a while: the freeze is over and its record has arrived
    for (let i = 0, last = -1; i < 60; i++) { const n = await page.evaluate(() => window.__long.length); if (n === last) return; last = n; await page.waitForTimeout(1500); }
  };
  const freeze = async (k, act, wait) => {
    await page.evaluate(() => { if (window.__long) window.__long.length = 0; }).catch(() => {});
    await act(); if (wait) await wait();
    await quiet();
    note(`freeze: ${k}`, +(Math.max(0, ...await page.evaluate(() => window.__long)) / 1000).toFixed(1), "s");
  };
  const held = async (k) => {
    await page.waitForTimeout(500);
    for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await page.waitForTimeout(200); }
    note(`held: ${k}`, Math.round((await cdp.send("Runtime.getHeapUsage")).usedSize / 1e6), "MB");
  };
  const long = { timeout: 180000 };
  const tab = (id) => page.evaluate((t) => document.querySelector(`#tabs [data-tab="${t}"]`).click(), id);
  const inTab = (cls, ready) => page.waitForFunction(([c, r]) => { const w = document.querySelector(`iframe.${c}`)?.contentWindow; return !!(w && w[r]?.ready); }, [cls, ready], long);
  const cited = (i) => JSON.parse(recs[i]).features.filter((f) => f.properties.role === "evidence").length;
  const shows = (i) => page.waitForFunction((k) => { const w = window.__ws, e = w.runs.get(w.shownRun()); return e?.card && e.record.tobler_run.site.name === `Site ${k}`; }, i + 1, long);
  const count = () => page.evaluate(() => { const w = window.__ws, e = w.runs.get(w.shownRun()); return e ? e.record.features.filter((f) => f.properties.role === "evidence" && f.geometry).length : 0; });
  // Which sites' analyses the page holds with their shapes.
  const whole = () => page.evaluate(() => [...window.__ws.runs.values()].filter((e) => e.card && e.record.features.every((f) => f.geometry)).map((e) => e.record.tobler_run.site.name).sort().join());
  const settled = async (want) => { for (let i = 0; i < 40 && await whole() !== want; i++) await page.waitForTimeout(250); return whole(); };
  const sheet = () => page.evaluate(() => document.querySelector("iframe.tv-report").contentWindow.document.querySelector("main").innerText.replace(/\s+/g, " ").replace(/\d{1,2} \w+ \d{4},? \d{2}:\d{2}/g, ""));
  // As a person does on a phone: All sites and projects, On the map, then the site's own button.
  const onTheMap = async (i, op) => {
    await page.evaluate(() => { document.querySelector(".ws-nudge [data-op='nudge-keep']")?.click(); document.querySelector("#sitetree .sw-trigger").click(); });
    await page.waitForSelector("#library .lib-pick[data-view='on-map']", { state: "attached", ...long });
    await page.evaluate(() => document.querySelector("#library .lib-pick[data-view='on-map']").click());
    await page.waitForFunction(([k, o]) => { const li = [...document.querySelectorAll("#library .lib-sites li")].find((x) => x.querySelector("strong")?.textContent === `Site ${k}`); const b = li?.querySelector(`[data-op="${o}"]`); b?.click(); return !!b; }, [i + 1, op], long);
    if (op === "lib-put-away") await page.evaluate(() => window.__toblerLibrary?.close?.());
  };
  const show = (i) => onTheMap(i, "lib-show-analysis");

  try {
    await freeze("opening the page", () => page.goto(`${BASE}/`), () => page.waitForFunction((n) => window.__ws?.draw && window.__ws.places.size === n && window.__ws.runs.size === n && !window.__ws.project()?.restoring, N, long));
    await shows(2);
    // Each site looked at once, as someone with three open does, so nothing is counted that was never loaded.
    await freeze("showing another site", () => show(0), () => shows(0));
    check(await count() === cited(0), `the first site opens with all ${cited(0)} of its findings`);
    await show(1); await shows(1); await quiet();
    check(await count() === cited(1), `and the second with all ${cited(1)}`);
    await freeze("showing a site seen before", () => show(2), () => shows(2));
    check(await count() === cited(2), "and the third, gone back to, with all of its own");
    const only = await settled("Site 3");
    check(only === "Site 3", `on a phone only the current site's analysis is held with its shapes (${only || "none"})`);
    check(await page.evaluate(() => document.querySelectorAll("#conversation .run").length) === N, "and every site keeps its analysis's card");
    await held("three sites open");
    await freeze("opening Report", () => tab("report"), () => inTab("tv-report", "__report"));
    const report = await page.evaluate(() => { const w = document.querySelector("iframe.tv-report").contentWindow.__report; return { engine: w.engine, maps: w.plans?.length || 0, full: w.full }; });
    check(report.engine === "engine" && report.full && report.maps > 3, `the report is drawn whole, with its ${report.maps} maps`);
    const before = await sheet();
    await freeze("opening Figures", () => tab("figures"), () => inTab("tv-figures", "__series"));
    const sheets = await page.evaluate(() => { const w = document.querySelector("iframe.tv-figures").contentWindow.__series; return { n: w.sheets.length, error: w.error }; });
    check(sheets.n > 3 && !sheets.error, `and Figures, with its ${sheets.n} sheets${sheets.error ? ` (${sheets.error})` : ""}`);
    await freeze("opening Briefing", () => tab("briefing"), () => page.waitForFunction(() => !!document.querySelector("iframe.tv-briefing")?.contentWindow?.__video, null, long));
    await tab("map"); await quiet();
    const left = await page.evaluate(() => [...document.querySelectorAll("#tabview iframe")].filter((f) => f.contentWindow.location.href !== "about:blank").length);
    check(left === 0, `on a phone no tab's page stays loaded once it's left (${left})`);
    await held("back on the map after the tabs");
    await page.screenshot({ path: `${process.env.SHOTS || "/tmp"}/realsize-map.png` });
    // Away to another site and back: the report says what it said, though its shapes have gone and come back.
    await show(0); await shows(0); await settled("Site 1"); await show(2); await shows(2); await settled("Site 3");
    await tab("report"); await inTab("tv-report", "__report");
    const after = await sheet();
    check(before.length > 2000 && after === before, `a report gone back to says exactly what it said (${before.length} and ${after.length} characters)`);
    // A site renamed, then its analysis changed, while the shapes are away: both saved, and the account still holds it whole.
    await tab("map");
    await page.evaluate(() => { const e = [...window.__ws.runs.values()].find((x) => x.record.tobler_run.site.name === "Site 1"); e.record.tobler_run.out_of_date = { noted_at: "2026-12-26T00:00:00.000Z", change: "edited" }; window.__ws.changed("runs"); });
    const saved = async () => [...objects].filter(([k]) => /\/runs\/[\w-]+\.json$/.test(k)).map(([, v]) => JSON.parse(v)).find((r) => r.tobler_run.out_of_date);
    for (let i = 0; i < 80 && !(await saved()); i++) await page.waitForTimeout(250);
    const kept = await saved();
    check(!!kept && kept.features.length === JSON.parse(recs[0]).features.length && JSON.stringify(kept.features) === JSON.stringify(JSON.parse(recs[0]).features) && !kept.tobler_run.shapes_away, "an analysis changed while its shapes are away is saved whole, every shape as it was");
    for (const k of [...objects.keys()]) if (/\/runs\//.test(k) && !keptBefore.includes(k)) objects.delete(k);
    writes -= 1; // that one
    check(await settled("Site 3") === "Site 3", "and they go again once it's saved");
    // Closed as a person closes one. The site on show stays.
    for (const [left, i] of [[2, 0], [1, 1]]) { await onTheMap(i, "lib-put-away"); await page.waitForFunction((n) => window.__ws.places.size === n, left, long); await page.keyboard.press("Escape"); await quiet(); }
    await held("two of the three closed");
    check(await page.evaluate(() => window.__ws.runs.size) === 1, "closing two sites takes their analyses off the page");
    check([...objects.keys()].filter((k) => /\/runs\//.test(k)).sort().join() === keptBefore, "the account holds the same analyses as before");
    check(!writes, `no analysis was sent again (${writes})`);
    check(!errors.length, `no page errors${errors.length ? `: ${[...new Set(errors)].slice(0, 3).join("; ")}` : ""}`);
  } finally { await browser.close(); }
  if (JUDGE) for (const [k, max] of Object.entries(LIMITS)) {
    const freezes = k.startsWith("freeze"), limit = freezes ? +(max * slower).toFixed(1) : max;
    const words = `${k}: ${got[k]} ${freezes ? "s" : "MB"} (limit ${limit})`;
    if (KNOWN.has(k) && got[k] > limit) console.log(`KNOWN ${words}`);
    else check(got[k] <= limit && !KNOWN.has(k), KNOWN.has(k) ? `${words}: within it now, so take it off KNOWN` : words);
  }
  return got;
}

for (let i = 0; i < RUNS; i++) { console.log(`run ${i + 1} of ${RUNS}`); await once(); }
if (RUNS > 1) { console.log("\nmiddle (lowest to highest):"); for (const [k, v] of Object.entries(figures)) { const s = [...v].sort((a, b) => a - b); console.log(`  ${k}: ${s[s.length >> 1]} (${s[0]} to ${s.at(-1)})`); } }
if (OUT) appendFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), slower, figures }) + "\n");
const failed = results.filter((x) => !x).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
