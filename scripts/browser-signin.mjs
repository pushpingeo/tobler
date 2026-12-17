// Sign-in on the preview (accounts step 3, 17 Dec). The page is served as https://beta.asktobler.com from the repo on
// disk, and its /auth/* answered by tobler-web's own code (web/accounts/auth.mjs) on the D1 schema in an in-memory
// SQLite, with the mailer faked (an outbox this check reads). The model and atlas are scripted, as in the other checks.
//   1. Signed out, "Share my sessions" off: the page works as before. A screen runs; the only request to tobler-web that
//      isn't a file is GET /auth/me; no request to Tobler's servers (tobler-web, the model route, the session log)
//      carries the site's outline. (The atlas and publishers are asked about the area round the site, as before: that's
//      how checks read.)
//   1b. Signed out, sharing on (the default; invariant 7 since 17 Dec ~22:28): the session log, and only it, carries
//      the outline as made, through tobler-web's /logs (web/accounts/logs.mjs, a fake API binding here), with no
//      account id.
//   2b. (after sign-in) A turn's log carries the account's id, put there by tobler-web from the session.
//   2. Sign in from the settings dialog: the link is emailed (faked), opening it shows a button and changes nothing,
//      the button signs in, the cookie is HttpOnly, Secure and SameSite=Lax, and the dialog says who's signed in.
//   3. The used link fails. A write from another origin (a form and a fetch on another site) is refused.
//   4. Sign out ends it. Desktop and phone screenshots of the dialog in /tmp.
// Run: node --import ./scripts/route-local.mjs scripts/browser-signin.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as turf from "@turf/turf";
import { headersFor } from "./web-headers.mjs";
import { goPlan } from "./plan-go.mjs";
import { cite } from "./scripted-refs.mjs";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handleLogs } from "../web/accounts/logs.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const BASE = "https://beta.asktobler.com";
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };

// tobler-web's /auth on node:sqlite, with a faked mailer.
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(`${ROOT}/web/accounts/schema.sql`, "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const outbox = [];
const mailer = { send: async (m) => { outbox.push(m); return { messageId: String(outbox.length) }; } };
const authAt = [];
async function auth(route) {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  headers.set("cf-connecting-ip", "198.51.100.7");
  const body = ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer();
  authAt.push(`${r.method()} ${new URL(r.url()).pathname}`);
  const res = await handleAuth(new Request(r.url(), { method: r.method(), headers, body }), { db, mailer, limiter: null, now: Date.now() });
  const out = {}; res.headers.forEach((v, k) => { out[k] = v; });
  const cookies = res.headers.getSetCookie(); // Headers.forEach leaves set-cookie out in Node
  if (cookies.length) out["set-cookie"] = cookies.join("\n");
  await route.fulfill({ status: res.status, headers: out, body: Buffer.from(await res.arrayBuffer()) });
}

// tobler-web's /logs, with tobler-api's Accounts entrypoint faked: what it was given is kept here.
const apiLogs = [];
const fakeApi = { log: async (a) => { apiLogs.push(a); return { status: 200, ok: true, day: new Date().toISOString().slice(0, 10) }; } };
async function logs(route) {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  headers.set("cf-connecting-ip", "198.51.100.7");
  const res = await handleLogs(new Request(r.url(), { method: r.method(), headers, body: r.postDataBuffer() }), { db, api: fakeApi });
  await route.fulfill({ status: res.status, headers: { "content-type": "application/json" }, body: Buffer.from(await res.arrayBuffer()) });
}

// The site on disk, served as beta.asktobler.com (as route-local does for localhost:8000).
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown", ".geojson": "application/json", ".txt": "text/plain" };
async function files(route) {
  const u = new URL(route.request().url());
  if (u.pathname.startsWith("/auth/")) return auth(route);
  if (u.pathname === "/logs") return logs(route);
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  try {
    let body = await readFile(ROOT + p);
    if (p === "/catalogue/readers.json") body = Buffer.from(JSON.stringify({ ...JSON.parse(body), default: "atlas" }));
    if (p === "/catalogue/pins.json") body = Buffer.from(JSON.stringify({ ...JSON.parse(body), read: "atlas" }));
    await route.fulfill({ status: 200, body, contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) });
  } catch { await route.fulfill({ status: 404, body: "not found" }); }
}

// A site with distinctive coordinates: if any request to Tobler's servers carried its outline, these would show.
const CENTRE = [-3.6123457, 55.9812347];
const r7 = (v) => Math.round(v * 1e7) / 1e7;
const sq = turf.bboxPolygon(turf.bbox(turf.buffer(turf.point(CENTRE), 0.4, { units: "kilometers" })));
const SITE = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [sq.geometry.coordinates[0].map((c) => c.map(r7))] } };
const MARKS = SITE.geometry.coordinates[0].flat().map((v) => String(v).slice(0, String(v).indexOf(".") + 6)); // 5 decimals: about 1 m

const json = (s) => "```json\n" + JSON.stringify(s) + "\n```";
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
const toolUse = (name, input) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: `t${Date.now()}`, name, input }], usage: { input_tokens: 100, output_tokens: 10 } });
function model(body) {
  if (body.prompt?.kind === "screen") return text(cite("Screened as solar.\n\n" + json({ decision: "progress", decision_why: "Nothing close.", flags: [], checked: [], data_gaps: [] }), body));
  const last = body.messages.at(-1);
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return text("Screened Area 1.");
  return toolUse("screen_site", { place: "Area 1", asset_type: "solar", stage: "concept" });
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent = []; // every request leaving the page, with its body
  page.on("request", (r) => sent.push({ url: r.url(), method: r.method(), body: r.postData() || "" }));
  await ctx.route(/openfreemap|nominatim|wikidata|overpass/, (r) => r.abort());
  await ctx.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await ctx.route(/tobler-api.*\/atlas/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { matches: 0, results: [], returned: 0, features: [] } } }) }));
  await ctx.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"ok":true}' }));
  await ctx.route(/gis\.ngdc\.noaa\.gov|emodnet/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"features":[],"samples":[]}' }));
  await ctx.route(`${BASE}/**`, files);
  await ctx.route("https://elsewhere.example/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>another site</title><p>another site</p>" }));
  const panel = () => (label === "phone" ? page.evaluate(() => document.getElementById("panel").classList.remove("collapsed")) : null);

  // 1. Signed out, sharing off: a screen, as before.
  authAt.length = 0;
  await page.addInitScript(() => { if (!sessionStorage.getItem("signin-check")) { localStorage.setItem("tobler.shareSessions", "no"); sessionStorage.setItem("signin-check", "1"); } });
  await page.goto(BASE + "/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await panel();
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 1", origin: { method: "drawn" } }), SITE);
  await page.fill("#say", "Screen Area 1 for a solar farm");
  await page.click("#ask button[type=submit]");
  await goPlan(page, { timeout: 15000 });
  await page.waitForSelector(".run", { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const ownNonFile = sent.filter((r) => r.url.startsWith(BASE) && (r.method !== "GET" || r.url.includes("/auth/") || r.url.includes("/runs")));
  check(ownNonFile.length === 1 && ownNonFile[0].method === "GET" && ownNonFile[0].url === `${BASE}/auth/me` && !ownNonFile[0].body,
    `${label}: signed out, the only request to tobler-web that isn't a file is GET /auth/me, with no body (${ownNonFile.map((r) => `${r.method} ${new URL(r.url).pathname}`).join(", ")})`);
  const ours = sent.filter((r) => r.url.startsWith(BASE) || /tobler-api[^/]*\/(v1\/messages|logs|v1\/read)/.test(r.url));
  const carrying = ours.filter((r) => MARKS.some((m) => (r.url + r.body).includes(m)));
  check(ours.some((r) => /\/v1\/messages/.test(r.url)) && carrying.length === 0,
    `${label}: signed out, a screen ran and none of the ${ours.length} requests to Tobler's servers carries the site's outline (${carrying.map((r) => r.url).join(", ") || "none"})`);
  check(await page.locator(".run").count() > 0, `${label}: the run card is there, as before`);

  // 1b. Signed out, sharing on: a turn naming the site; the session log carries its outline as made, with no account.
  await page.evaluate(() => localStorage.removeItem("tobler.shareSessions"));
  const sentBefore = sent.length, logsBefore = apiLogs.length;
  await page.fill("#say", "Screen Area 1 for a solar farm");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const later = sent.slice(sentBefore).filter((r) => r.url.startsWith(BASE) || /tobler-api[^/]*\/(v1\/messages|logs|v1\/read)/.test(r.url));
  const carriers = later.filter((r) => MARKS.some((m) => (r.url + r.body).includes(m)));
  const placeLogs = apiLogs.slice(logsBefore).filter((a) => a.log?.place);
  check(carriers.length > 0 && carriers.every((r) => r.url === `${BASE}/logs`) && placeLogs.length === 1
    && JSON.stringify(placeLogs[0].log.place.geometry) === JSON.stringify(SITE.geometry) && apiLogs.slice(logsBefore).every((a) => a.account === null),
    `${label}: signed out, sharing on: only the session log carries the outline, as made (${carriers.length} requests, all to /logs), with no account id`);

  // 2. Sign in from the settings dialog.
  const openSettings = async () => { await panel(); await page.click("#gear"); await page.waitForSelector("#settings[open]"); };
  await openSettings();
  check(await page.locator("#account").isVisible(), `${label}: the dialog shows the Account box where accounts are available`);
  await page.fill("#account-email", `rob+${label}@example.com`);
  const before = outbox.length;
  await page.click('[data-op="account-link"]');
  await page.waitForFunction(() => /on its way/.test(document.getElementById("account-status").textContent), null, { timeout: 5000 });
  check(outbox.length === before + 1 && outbox.at(-1).to === `rob+${label}@example.com`, `${label}: one sign-in email goes to the address typed`);
  await page.screenshot({ path: `/tmp/signin-${label}-sent.png` });
  const mailView = await ctx.newPage();
  await mailView.setContent(outbox.at(-1).html);
  await mailView.screenshot({ path: `/tmp/signin-${label}-email.png`, fullPage: true });
  await mailView.close();
  const link = /https:\/\/\S+\/auth\/verify\?t=[A-Za-z0-9_-]{43}/.exec(outbox.at(-1).text)[0];
  check(link.startsWith(`${BASE}/auth/verify?t=`), `${label}: the link is to the page's own host`);
  await page.goto(link);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.screenshot({ path: `/tmp/signin-${label}-verify.png` });
  check(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes("Public Sans") && !!document.querySelector("header.bar .brand")),
    `${label}: the link's page wears Tobler's own look (its stylesheet, font and brand bar)`);
  check(sql.prepare("SELECT COUNT(*) AS c FROM login_tokens WHERE used_at IS NOT NULL").get().c === (label === "desktop" ? 0 : 1), `${label}: opening the link uses nothing`);
  // The button's POST is answered here; Playwright then follows the 303 over the real network, not through these routes,
  // so the check reads the 303 and the cookie, then opens the page itself.
  const [resp] = await Promise.all([page.waitForResponse((r) => r.url() === `${BASE}/auth/verify` && r.request().method() === "POST"), page.click("button")]);
  check(resp.status() === 303 && (await resp.allHeaders()).location === "/", `${label}: the button signs in and goes back to the workspace (${resp.status()})`);
  await page.goto(BASE + "/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const c = (await ctx.cookies(BASE)).find((x) => x.name === COOKIE);
  check(c && c.httpOnly && c.secure && c.sameSite === "Lax" && c.path === "/" && c.domain === "beta.asktobler.com" && !(await page.evaluate(() => document.cookie)).includes("tobler_session"),
    `${label}: the cookie is ${COOKIE}: HttpOnly (the page's script can't read it), Secure, SameSite=Lax, this host only`);
  await openSettings();
  await page.waitForFunction(() => !document.querySelector("#account .signed-in").hidden, null, { timeout: 5000 });
  check((await page.locator("#account .who").textContent()) === `rob+${label}@example.com`, `${label}: the dialog says who's signed in`);
  await page.screenshot({ path: `/tmp/signin-${label}-in.png` });

  // 2b. Signed in: a turn's log entries carry the account's id, from the session.
  await page.keyboard.press("Escape");
  await panel();
  const inBefore = apiLogs.length;
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 2", origin: { method: "drawn" } }), SITE);
  await page.fill("#say", "What is Area 2?");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const uid = sql.prepare("SELECT id FROM users WHERE email = ?").get(`rob+${label}@example.com`).id;
  const signedIn = apiLogs.slice(inBefore);
  check(signedIn.length >= 2 && signedIn.every((a) => a.account === uid) && signedIn.some((a) => JSON.stringify(a.log?.place?.geometry) === JSON.stringify(SITE.geometry)),
    `${label}: signed in, the turn's log and the place's outline carry the account's id (${signedIn.length} entries)`);

  // 3. The used link fails; a write from another origin is refused.
  const sessionsBefore = sql.prepare("SELECT COUNT(*) AS c FROM sessions").get().c;
  const again = await page.evaluate(async (t) => {
    const r = await fetch("/auth/verify", { method: "POST", body: new URLSearchParams({ t }), redirect: "manual" });
    return { status: r.status, type: r.type, text: await r.text() };
  }, new URL(link).searchParams.get("t"));
  const sessions = sql.prepare("SELECT COUNT(*) AS c FROM sessions").get().c;
  check(/used or has expired/.test(again.text) && sessions === sessionsBefore, `${label}: the used link fails and starts no session (${again.status}; sessions ${sessionsBefore} → ${sessions})`);
  await page.goto("https://elsewhere.example/");
  const cross = await page.evaluate(async (base) => {
    const r = await fetch(`${base}/auth/link`, { method: "POST", mode: "no-cors", credentials: "include", headers: { "content-type": "text/plain" }, body: JSON.stringify({ email: "victim@example.com" }) }).catch(() => null);
    return !!r;
  }, BASE);
  await page.waitForTimeout(300);
  const formPost = await page.evaluate((base) => {
    const f = document.createElement("form"); f.method = "post"; f.action = `${base}/auth/signout`; document.body.append(f); f.submit(); return true;
  }, BASE);
  await page.waitForLoadState("load").catch(() => {});
  const crossBody = await page.textContent("body").catch(() => "");
  check(cross && formPost && /own pages/.test(crossBody) && !outbox.some((m) => m.to === "victim@example.com"),
    `${label}: writes from another site are refused: no email sent, the form's sign-out answered 403`);
  await page.goto(BASE + "/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const stillIn = await page.evaluate(() => fetch("/auth/me").then((r) => r.json()));
  check(stillIn.signed_in === true, `${label}: the other site's sign-out did nothing`);

  // 4. Sign out.
  await openSettings();
  await page.click('[data-op="account-signout"]');
  await page.waitForFunction(() => !document.querySelector("#account .signed-out").hidden, null, { timeout: 5000 });
  const after = await page.evaluate(() => fetch("/auth/me").then((r) => r.json()));
  check(after.signed_in === false && after.available === true, `${label}: signing out ends the session`);
  check(errors.length === 0, `${label}: no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
