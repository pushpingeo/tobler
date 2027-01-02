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
//   2c. (accounts step 5, 18 Dec) Signed in, the account keeps the page's places (tobler-web's /places on the same
//      in-memory D1 and a fake R2): a site made now is saved with its outline as made, its screen as a full record; the
//      browser project from before signing in isn't sent and isn't saved over (never both live); a reload opens the
//      account's places and runs; a site from a secured service is kept only after the yes, without its address.
//   2d. (accounts step 6, 18 Dec) On sign-in, the browser project is offered once, in one card. "Keep them in this
//      browser" moves nothing (no request names its place) and isn't asked again after a reload; Settings → Account
//      still lists it and asks again. A yes moves it: after a reload it opens from the account with its screen, the
//      browser keeps it marked (not deleted), and a secured place in it, without its own yes, stays in this browser.
//   2e. (accounts step 7, 18 Dec) The browser's moved copies leave only once read back: after the move's reload the moved
//      project is gone from this browser, while a marked project holding a site the account doesn't have, and a site
//      whose screen the account doesn't have, stays as it was.
//   4. Sign out ends it, and the page reloads without the account's places; signed out, no request goes to /places.
//   5. (accounts step 7) Sign in again and delete the account from Settings → Account: the dialog asks for the email,
//      the delete signs the page out, D1 and R2 hold nothing of the account (but its log days and deletion row, waiting
//      for the release's log store), a reload shows the signed-out page with nothing from the account, and what this
//      browser kept for it (the box left unticked) is an ordinary project again.
//      Desktop and phone screenshots of the dialogs in /tmp.
// Run: node --import ./scripts/route-local.mjs scripts/browser-signin.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as turf from "@turf/turf";
import { headersFor } from "./web-headers.mjs";
import { goPlan } from "./plan-go.mjs";
import { openReport, closeReport } from "./report-tab.mjs";
import { cite } from "./scripted-refs.mjs";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handleLogs } from "../web/accounts/logs.mjs";
import { handlePlaces, putPlace, putRun } from "../web/accounts/places.mjs";
import { handleProjects, putWorkingSet } from "../web/accounts/projects.mjs";
import { handleAccount } from "../web/accounts/deleteaccount.mjs";
import { runHash } from "../js/browsermove.js";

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
const fakeApi = { log: async (a) => { apiLogs.push(a); return { status: 200, ok: true, day: new Date().toISOString().slice(0, 10) }; },
  // As the release's log store answers until it has forget() (accounts step 7: the deletion waits for it).
  forgetLogs: async () => { throw new Error('The RPC receiver does not implement the method "forget".'); } };
async function logs(route) {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  headers.set("cf-connecting-ip", "198.51.100.7");
  const res = await handleLogs(new Request(r.url(), { method: r.method(), headers, body: r.postDataBuffer() }), { db, api: fakeApi });
  await route.fulfill({ status: res.status, headers: { "content-type": "application/json" }, body: Buffer.from(await res.arrayBuffer()) });
}

// tobler-web's /places on the same D1, with R2 as a Map.
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? {} : null), put: async (k, v) => { objects.set(k, String(v)); }, delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
};
async function placesRoute(route) {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  const body = ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer();
  const res = await handlePlaces(new Request(r.url(), { method: r.method(), headers, body }), { db, bucket });
  await route.fulfill({ status: res.status, headers: { "content-type": "application/json" }, body: Buffer.from(await res.arrayBuffer()) });
}
// tobler-web's /working-set and /projects (the working set, 19 Dec) on the same D1.
async function projectsRoute(route) {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  const body = ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer();
  const res = await handleProjects(new Request(r.url(), { method: r.method(), headers, body }), { db, bucket });
  await route.fulfill({ status: res.status, headers: { "content-type": "application/json" }, body: Buffer.from(await res.arrayBuffer()) });
}
// tobler-web's /account on the same D1 and R2, with stored runs as another Map.
const runObjects = new Map();
const runsBucket = {
  get: async (k) => (runObjects.has(k) ? { text: async () => runObjects.get(k) } : null), put: async (k, v) => { runObjects.set(k, String(v)); },
  delete: async (k) => { for (const x of [].concat(k)) runObjects.delete(x); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...runObjects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, customMetadata: {} })), truncated: false }),
};
bucket.list = async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false });
async function accountRoute(route) {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  const body = ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer();
  const res = await handleAccount(new Request(r.url(), { method: r.method(), headers, body }), { db, places: bucket, runs: runsBucket, api: fakeApi });
  const out = { "content-type": "application/json" };
  const cookies = res.headers.getSetCookie();
  if (cookies.length) out["set-cookie"] = cookies.join("\n");
  await route.fulfill({ status: res.status, headers: out, body: Buffer.from(await res.arrayBuffer()) });
}
const accountPlaces = (uid) => sql.prepare(`SELECT p.id, p.name, p.version, p.body_key FROM places p JOIN tuples t ON t.object = 'place:' || p.id
  WHERE t.subject = ? AND p.deleted_at IS NULL ORDER BY p.created_at`).all(`user:${uid}`);
const bodyOf = (row) => JSON.parse(objects.get(row.body_key));

// The site on disk, served as beta.asktobler.com (as route-local does for localhost:8000).
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown", ".geojson": "application/json", ".txt": "text/plain" };
async function files(route) {
  const u = new URL(route.request().url());
  if (u.pathname.startsWith("/auth/")) return auth(route);
  if (u.pathname === "/logs") return logs(route);
  if (u.pathname === "/places" || u.pathname.startsWith("/places/")) return placesRoute(route);
  if (u.pathname === "/working-set" || u.pathname.startsWith("/projects")) return projectsRoute(route);
  if (u.pathname.startsWith("/account/")) return accountRoute(route);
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
// A real full UK record (slim-first's held screen).
const OLD_RUN = (({ record, ...r }) => record || r)(JSON.parse(readFileSync(new URL("../test/fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8")));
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
  const consoleLines = [];
  page.on("console", (m) => { if (/Moved copies/.test(m.text())) consoleLines.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message + " @ " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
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
  const ownNonFile = sent.filter((r) => r.url.startsWith(BASE) && (r.method !== "GET" || r.url.includes("/auth/") || /\/runs(\/|\?|$)/.test(new URL(r.url).pathname)));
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
  const openSettings = async () => { await panel(); await page.click("#gear"); await page.waitForSelector("#settings[open]"); await page.click('#settings [data-tab="privacy"]'); }; // the Account box is on Privacy and account (20 Dec)
  const openSignIn = async () => { await panel(); await page.click("#who-btn"); await page.waitForSelector("#signin[open]"); };
  await openSettings();
  check(await page.locator("#account").isVisible(), `${label}: the dialog shows the Account box where accounts are available`);
  await page.click('[data-op="account-open"]');
  check(await page.evaluate(() => !document.getElementById("settings").open && document.getElementById("signin").open && document.activeElement?.id === "account-email"), `${label}: Settings' button opens the sign-in box at the email`);
  await page.click("#signin .close");
  check((await page.locator("#who-btn").textContent()).trim() === "Sign in", `${label}: signed out, the header says Sign in`);
  await openSignIn();
  await page.fill("#account-email", `rob+${label}@example.com`);
  const before = outbox.length;
  await page.click('[data-op="account-link"]');
  await page.waitForFunction(() => /on its way/.test(document.getElementById("signin-status").textContent), null, { timeout: 5000 });
  check(outbox.length === before + 1 && outbox.at(-1).to === `rob+${label}@example.com`, `${label}: one sign-in email goes to the address typed`);
  check(await page.locator("#signin .code-row").isVisible() && /\b\d{6}\b/.test(outbox.at(-1).text) && /6-digit code here to sign in this window/.test(await page.locator("#signin-status").textContent()),
    `${label}: the email carries a code too, and the dialog asks for it (Rob, 20 Dec: a link can open in another window)`);
  await page.screenshot({ path: `/tmp/signin-${label}-sent.png` });
  const mailView = await ctx.newPage();
  await mailView.setContent(outbox.at(-1).html);
  await mailView.screenshot({ path: `/tmp/signin-${label}-email.png`, fullPage: true });
  await mailView.close();
  const link = /https:\/\/\S+\/auth\/verify\?t=[A-Za-z0-9_-]{43}/.exec(outbox.at(-1).text)[0];
  check(link.startsWith(`${BASE}/auth/verify?t=`), `${label}: the link is to the page's own host`);
  // The link opens in another window of this browser (a mail app does that), not this tab.
  const lp = await ctx.newPage();
  await lp.goto(link);
  await lp.waitForLoadState("networkidle").catch(() => {});
  await lp.screenshot({ path: `/tmp/signin-${label}-verify.png` });
  check(await lp.evaluate(() => getComputedStyle(document.body).fontFamily.includes("Public Sans") && !!document.querySelector("header.bar .brand")),
    `${label}: the link's page wears Tobler's own look (its stylesheet, font and brand bar)`);
  check(sql.prepare("SELECT COUNT(*) AS c FROM login_tokens WHERE email = ? AND used_at IS NOT NULL").get(`rob+${label}@example.com`).c === 0, `${label}: opening the link uses nothing`);
  // The button's POST is answered here; Playwright then follows the 303 over the real network, not through these routes,
  // so the check reads the 303 and the cookie, then opens the page itself.
  const [resp] = await Promise.all([lp.waitForResponse((r) => r.url() === `${BASE}/auth/verify` && r.request().method() === "POST"), lp.click("button")]);
  check(resp.status() === 303 && (await resp.allHeaders()).location === "/", `${label}: the button signs in and goes back to the workspace (${resp.status()})`);
  await lp.close();
  // Back in the tab that asked: it notices the sign-in and reloads, so what's here is offered into the account.
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), page.evaluate(() => window.dispatchEvent(new Event("focus")))]);
  check(await page.evaluate(async () => (await (await fetch("/auth/me")).json()).signed_in), `${label}: back in the tab that asked, it sees the sign-in from the other window and reloads itself`);
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await panel();
  const offered = await page.waitForSelector(".move-offer", { timeout: 15000 }).then(() => page.locator(".move-offer").textContent()).catch(() => "");
  check(/from before you signed in/.test(offered) && /Area 1|Project/.test(offered) && /1 site/.test(offered),
    `${label}: signed in, the browser project is offered into the account in one card (${offered.slice(0, 90)}…)`);
  await page.screenshot({ path: `/tmp/signin-${label}-move-offer.png` });
  await page.locator(".move-offer").screenshot({ path: `/tmp/signin-${label}-move-card.png` }).catch(() => {});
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
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 2", status: "accepted", origin: { method: "drawn" } }), SITE);
  await page.fill("#say", "What is Area 2?");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const uid = sql.prepare("SELECT id FROM users WHERE email = ?").get(`rob+${label}@example.com`).id;
  const signedIn = apiLogs.slice(inBefore);
  check(signedIn.length >= 2 && signedIn.every((a) => a.account === uid) && signedIn.some((a) => JSON.stringify(a.log?.place?.geometry) === JSON.stringify(SITE.geometry)),
    `${label}: signed in, the turn's log and the place's outline carry the account's id (${signedIn.length} entries)`);

  // 2c. Signed in, the account keeps the page's places (accounts step 5).
  const idb = () => page.evaluate(() => new Promise((ok) => { const q = indexedDB.open("tobler"); q.onsuccess = () => { const t = q.result.transaction("projects").objectStore("projects").getAll(); t.onsuccess = () => ok(t.result.map((p) => ({ id: p.id, updated_at: p.updated_at, names: p.places.map((x) => x.name) }))); }; q.onerror = () => ok([]); }));
  await page.waitForFunction(() => window.__ws.places.size >= 1, null, { timeout: 5000 });
  await page.waitForTimeout(1500);
  let rows = accountPlaces(uid);
  const area2 = rows.find((r) => r.name === "Area 2");
  check(area2 && JSON.stringify(bodyOf(area2).feature.geometry) === JSON.stringify(SITE.geometry) && bodyOf(area2).origin.method === "drawn",
    `${label}: signed in, a site made now is kept in the account, outline as made (${rows.map((r) => r.name).join(", ") || "none"}; ${sent.filter((r) => r.url.includes("/places")).map((r) => `${r.method} ${new URL(r.url).pathname.slice(0, 20)}`).join(", ")})`);
  check(!rows.some((r) => r.name === "Area 1") && !(await page.evaluate(() => [...window.__ws.places.values()].some((p) => p.name === "Area 1"))),
    `${label}: the browser project from before signing in isn't sent to the account or opened (step 6 will offer it)`);
  const idbBefore = JSON.stringify(await idb());
  await page.fill("#say", "Screen Area 2 for a solar farm");
  await page.click("#ask button[type=submit]");
  await goPlan(page, { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  rows = accountPlaces(uid);
  const kept2 = bodyOf(rows.find((r) => r.name === "Area 2"));
  const runKeys = [...objects.keys()].filter((k) => k.startsWith(`p/${kept2.id}/runs/`));
  check(kept2.runs.length >= 1 && runKeys.length >= 1 && JSON.parse(objects.get(runKeys[0])).tobler_run?.place_id === kept2.id,
    `${label}: signed in, the screen is kept as a full record and the place lists it (${kept2.runs.length} run, ${runKeys.length} object)`);
  check(JSON.stringify(await idb()) === idbBefore, `${label}: signed in, the browser project isn't saved (never both live)`);
  // Removed in words, then undone (F132, 24 Dec): the account hides it at once, and takes it back whole, analyses and
  // all, though a deleted site refuses every other write.
  const row2 = () => sql.prepare("SELECT deleted_at, erased_at, version FROM places WHERE id = ?").get(kept2.id);
  await page.evaluate(() => window.__ws.host.removePlace("Area 2", { by: "analyst", reason: "you asked", undo: true }));
  await page.waitForTimeout(2500);
  const hidden = row2();
  await panel();
  await page.click('.shape.gone [data-op="undo"]');
  await page.waitForTimeout(2500);
  const undone = row2(), body2 = bodyOf(accountPlaces(uid).find((r) => r.id === kept2.id) || rows.find((r) => r.name === "Area 2"));
  check(hidden.deleted_at && !hidden.erased_at && !undone.deleted_at && body2.runs.length === kept2.runs.length && (await page.evaluate(() => [...window.__ws.places.values()].some((p) => p.name === "Area 2"))),
    `${label}: signed in, a site removed in words is hidden, and Undo brings it back to the account with its ${kept2.runs.length} analysis (deleted ${!!hidden.deleted_at} → ${!!undone.deleted_at})`);
  // Undo pressed before the removal has been sent: nothing to take back, and it's still there.
  await page.evaluate(() => { window.__ws.host.removePlace("Area 2", { by: "analyst", reason: "you asked", undo: true }); document.querySelector('.shape.gone [data-op="undo"]').click(); });
  await page.waitForTimeout(3500);
  const said2 = await page.evaluate(() => [...document.querySelectorAll(".msg")].map((m) => m.textContent).filter((t) => /couldn't be saved|changed somewhere else/.test(t)));
  check(!row2().deleted_at && !said2.length, `${label}: signed in, an Undo straight away leaves it kept, with no complaint (${said2.join("; ") || "none"})`);
  // A site from a secured service: asked first; kept after the yes, without the service's address.
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Org site", status: "accepted",
    origin: { method: "service", features: [{ label: "Site 7" }], service: { url: "https://services.arcgis.com/SECRETORG/arcgis/rest/services/S/FeatureServer/0", host: "services.arcgis.com", layer: "Sites", secured: true, licence: "your own or your organisation's data" } } }), SITE);
  await page.waitForSelector('[data-op="secured-keep"]', { timeout: 5000 });
  await page.waitForTimeout(1200);
  check(!accountPlaces(uid).some((r) => r.name === "Org site"), `${label}: a site from a secured service isn't kept before the yes`);
  await page.screenshot({ path: `/tmp/signin-${label}-secured.png` });
  await page.click('[data-op="secured-keep"]');
  await page.waitForTimeout(1500);
  const org = accountPlaces(uid).find((r) => r.name === "Org site");
  check(org && bodyOf(org).origin.service.layer === "Sites" && !objects.get(org.body_key).includes("SECRETORG") && bodyOf(org).origin.service.kept_yes_at,
    `${label}: after the yes it's kept, with the layer's name and without the service's address`);
  // F102 (18 Dec): a site made through MCP keeps the desk's id (m<n>-…), which Terra Draw's default rule refused, so the
  // page dropped it on opening the account, with no message. Put one in the account as MCP's desk does.
  const deskId = `m7-desk${label}`;
  const deskPut = await putPlace({ db, bucket }, `user:${uid}`, deskId, { version: 0, body: { id: deskId, name: "Desk site", alias: "Desk site", kind: "Polygon", feature: SITE, status: "accepted", origin: { method: "drawn" }, edits: [], runs: [] } });
  check(deskPut.ok, `${label}: a desk-made place goes into the account (${deskPut.error || "ok"})`);
  // Slim-first (18 Dec): an older place with a screen of its own; on opening, only the newest place with screens comes
  // full, so this screen arrives slim and is held without a card until picked.
  const oldId = `m8-older${label}`;
  const oldRec = structuredClone(OLD_RUN); oldRec.tobler_run.id = "R90"; oldRec.tobler_run.place_id = oldId;
  oldRec.tobler_run.added = [{ atlas_id: "atlas-wrecks", dataset: "Worldwide wreck locations", publisher: "EMODnet", licence: "CC BY 4.0", licence_class: "open", topic: "heritage", for: "shipwrecks", checked_at: "2026-12-01T09:00:00Z", count: 2, inside: 0 }];
  const oldSite = oldRec.features.find((f) => f.properties.role === "site");
  const OLD_AT = Date.parse("2026-12-01T09:00:00Z");
  await putPlace({ db, bucket, now: OLD_AT }, `user:${uid}`, oldId, { version: 0, body: { id: oldId, name: "Older site", alias: "Older site", kind: "Polygon", feature: { type: "Feature", properties: {}, geometry: oldSite.geometry }, status: "accepted", origin: { method: "drawn" }, edits: [], runs: [] } });
  const oldRun = await putRun({ db, bucket }, `user:${uid}`, oldId, JSON.stringify(oldRec));
  // The working set (19 Dec): each open site's newest screen comes full and the rest slim, so the older place has a newer
  // screen (R91) and R90 is the one held.
  const newRec = structuredClone(OLD_RUN); newRec.tobler_run.id = "R91"; newRec.tobler_run.place_id = oldId; newRec.tobler_run.started_at = "2026-12-01T10:00:00Z";
  const newRun = await putRun({ db, bucket }, `user:${uid}`, oldId, JSON.stringify(newRec));
  const oldPut = await putPlace({ db, bucket, now: OLD_AT + 1000 }, `user:${uid}`, oldId, { version: 1, body: { id: oldId, name: "Older site", alias: "Older site", kind: "Polygon", feature: { type: "Feature", properties: {}, geometry: oldSite.geometry }, status: "accepted", origin: { method: "drawn" }, edits: [], runs: [oldRun.hash, newRun.hash] } });
  check(oldRun.ok && newRun.ok && oldPut.ok, `${label}: an older place with two screens goes into the account (${oldRun.error || oldPut.error || "ok"})`);
  // Made outside the page (MCP, a test): they're opened because the working set names them, as the switcher's Open would.
  const openFour = accountPlaces(uid).filter((r) => ["Area 2", "Org site", "Desk site", "Older site"].includes(r.name)).map((r) => r.id);
  await putWorkingSet({ db }, `user:${uid}`, openFour);
  // A reload opens the account's places and the screen.
  const sentAtReload = sent.length;
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw && window.__ws.places.size >= 2, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  const back = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name), runs: window.__ws.runs.size, note: [...document.querySelectorAll(".msg.note")].map((n) => n.textContent).join(" ") }));
  check(back.names.includes("Area 2") && back.names.includes("Org site") && back.runs >= 1 && /from your account/.test(back.note),
    `${label}: a reload opens the account's places and screen (${back.names.join(", ")}; ${back.runs} run)`);
  check(back.names.includes("Desk site") && !/couldn't be shown/.test(back.note), `${label}: a place made through MCP (id ${deskId}) opens on the web page (${back.names.join(", ")})`);
  // One request opens the account (the shell's tabs, 18 Dec: GET /places?open=1), not one per place and run.
  const opens = sent.slice(sentAtReload).filter((r) => r.url.startsWith(`${BASE}/places`) && r.method === "GET");
  // The working set (19 Dec): the list (GET /places) and the open sites in one request (GET /places?open=1&…&ids=), not
  // one per place and run.
  check(opens.filter((r) => r.url.startsWith(`${BASE}/places?open=1`)).length === 1 && opens.length === 2 && opens.some((r) => r.url === `${BASE}/places`), `${label}: the reload opens the account with the list and one request, GET /places?open=1 (then: ${opens.map((r) => r.url.slice(BASE.length, BASE.length + 40)).join(", ")})`);
  // The Report tab, signed in: the page inside reads the whole run from the workspace, which had it from the account.
  if (await page.locator('.run').count()) {
    if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
    const rp = await openReport(page);
    const rep = await rp.evaluate(() => ({ full: window.__report?.full, error: window.__report?.error || "", h1: document.querySelector("main h1")?.textContent || "" }));
    check(rep.full === true && !rep.error && /Area 2/.test(rep.h1), `${label}: signed in, the Report tab shows the account's screen with the whole run (full ${rep.full}; ${rep.error || rep.h1})`);
    await page.screenshot({ path: `/tmp/signin-${label}-report-tab.png` });
    await closeReport(page);
  }
  // Slim-first: the older screen came slim, is held without a card and is said; the request asked for slim.
  check(opens.some((r) => r.url.startsWith(`${BASE}/places?open=1&slim=1&ids=`)), `${label}: the page opens the working set slim-first (?open=1&slim=1&ids=)`);
  const heldNow = await page.evaluate(() => { const e = window.__ws.runById("R90"); return { has: !!e, card: !!e?.card, shared: !!e?.record.tobler_run.shared }; });
  check(heldNow.has && !heldNow.card && heldNow.shared && /One earlier analysis is saved with its site: open the Report tab and pick it from the list/.test(back.note) && await page.locator('.run[data-run="R90"]').count() === 0,
    `${label}: the older screen arrives slim and is held without a card, and the note says where it is (${JSON.stringify(heldNow)})`);
  const versionsBefore = JSON.stringify(accountPlaces(uid).map((r) => r.version));
  const runPostsBefore = sent.filter((r) => r.method === "POST" && /\/places\/[^/]+\/runs$/.test(r.url)).length;
  await page.waitForTimeout(1500);
  check(JSON.stringify(accountPlaces(uid).map((r) => r.version)) === versionsBefore, `${label}: opening the account's places writes nothing back`);
  // Picked in the screen list on the Report tab (the switcher shows a site's newest screen only, 20 Dec): the full record
  // comes from the account, then its card; the slim copy is never sent back.
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await openReport(page, '.run[data-run="R91"]');
  const k90 = await page.evaluate(() => [...window.__ws.runs.entries()].find(([, e]) => e.record.tobler_run.id === "R90")?.[0]);
  await page.selectOption("#tabview .tv-pick", k90);
  await page.waitForSelector('.run[data-run="R90"]', { timeout: 20000 }).catch(() => null);
  const picked = await page.evaluate(() => { const e = window.__ws.runById("R90"); return { card: !!e?.card, shared: !!e?.record.tobler_run.shared, features: e?.record.features.length || 0, onMap: window.__ws.shownRun || null }; });
  check(picked.card && !picked.shared && picked.features === OLD_RUN.features.length && sent.some((r) => r.method === "GET" && r.url === `${BASE}/places/${oldId}/runs/${oldRun.hash}`),
    `${label}: picking the held screen fetches its full record and builds its card (${JSON.stringify(picked)})`);
  await page.waitForTimeout(1500);
  check(sent.filter((r) => r.method === "POST" && /\/places\/[^/]+\/runs$/.test(r.url)).length === runPostsBefore && JSON.stringify(bodyOf(accountPlaces(uid).find((r) => r.id === oldId)).runs) === JSON.stringify([oldRun.hash, newRun.hash]),
    `${label}: no screen is sent back to the account (slim or full), and the older place still lists its two screens`);
  // Step 2: once the held screen is full, the layer it brought in joins its site, and the account is sent it.
  await page.waitForTimeout(1500);
  const oldLayers = (bodyOf(accountPlaces(uid).find((r) => r.id === oldId)).layers || []).map((l) => `${l.dataset}|${l.from_run}`);
  check(oldLayers.join() === "Worldwide wreck locations|R90", `${label}: the older site's brought-in layer is kept on the site in the account once its screen is opened (${oldLayers.join("; ") || "none"})`);
  await closeReport(page).catch(() => {});
  // Where it's saved is said once, in the library's header (Rob, 20 Dec: not in the site header, which opens it).
  await page.evaluate(() => document.querySelector("#sitetree .sw-trigger").click());
  await page.waitForFunction(() => /Saved in your account\./.test(document.querySelector(".library .lib-where")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
  const where = await page.evaluate(() => ({ lib: document.querySelector(".library .lib-where")?.textContent || "", sw: /Saved|Kept/.test(document.getElementById("sitetree").textContent) }));
  check(where.lib === "Saved in your account." && !where.sw, `${label}: signed in, the library's header says the work is kept in the account; the switcher doesn't repeat it (${where.lib})`);
  await page.keyboard.press("Escape");
  check(await page.evaluate(() => document.querySelector(".library")?.hidden && document.activeElement?.classList.contains("sw-trigger")), `${label}: closing the library sends focus back to the site header`);
  await page.screenshot({ path: `/tmp/signin-${label}-held-picked.png` });

  // The working set (19 Dec): an account of 12 places opens only the 2 in its working set; the other 10 are listed in
  // the switcher as kept, not open, and nothing about them is loaded.
  for (let i = 0; i < 8; i++) {
    const fid = `m9-filler${i}${label}`;
    await putPlace({ db, bucket }, `user:${uid}`, fid, { version: 0, body: { id: fid, name: `Filler ${i + 1}`, alias: `Filler ${i + 1}`, kind: "Polygon", feature: { type: "Feature", properties: {}, geometry: oldSite.geometry }, status: "accepted", origin: { method: "drawn" }, edits: [], runs: [] } });
  }
  await putWorkingSet({ db }, `user:${uid}`, [deskId, oldId]);
  const twelveAt = sent.length;
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw && window.__ws.places.size >= 2, null, { timeout: 40000 });
  await page.waitForTimeout(1200);
  const openReq = sent.slice(twelveAt).filter((r) => r.url.startsWith(`${BASE}/places?open=1`));
  await page.evaluate(() => document.querySelector("#sitetree .sw-trigger").click());
  await page.waitForSelector("#library:not([hidden]) .lib-pick[data-view='on-map']", { timeout: 20000 });
  const twelve = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name).sort(), all: window.__toblerLibrary.state().data.sites.length,
    onMap: document.querySelector("#library .lib-pick[data-view='on-map'] .n")?.textContent || "",
    current: document.querySelector("#sitetree .sw-sub")?.textContent || "", count: document.querySelector("#sitetree .sw-project")?.textContent || "" }));
  await page.evaluate(() => window.__toblerLibrary.close());
  check(accountPlaces(uid).length >= 12 && twelve.names.join() === "Desk site,Older site" && twelve.onMap === "2" && twelve.all >= 12 && openReq.length === 1 && openReq[0].url.split("ids=")[1].split(",").length === 2,
    `${label}: an account of ${accountPlaces(uid).length} places opens only its 2 open sites; All sites and projects lists them all, 2 on the map (${twelve.names.join(", ")}; ${twelve.all} listed, ${twelve.onMap} on the map; "${twelve.current}", ${twelve.count})`);
  await page.screenshot({ path: `/tmp/signin-${label}-twelve.png` });
  // Back to the four, for what follows.
  await putWorkingSet({ db }, `user:${uid}`, openFour);
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw && window.__ws.places.size >= 4, null, { timeout: 40000 });
  await page.waitForTimeout(800);

  // 2d. Step 6: "no" moves nothing and isn't asked again; Settings asks again; a yes moves it, marked in the browser.
  const projOf = () => page.evaluate(() => new Promise((ok) => { const q = indexedDB.open("tobler"); q.onsuccess = () => { const t = q.result.transaction("projects").objectStore("projects").getAll(); t.onsuccess = () => ok(t.result); }; }));
  const browserProj = (await projOf()).find((p) => p.id !== "account-local" && p.places.some((x) => x.name === "Area 1"));
  const area1Id = browserProj?.places.find((x) => x.name === "Area 1")?.id;
  await panel();
  await page.waitForSelector('[data-op="move-no"]', { timeout: 15000 });
  const noAt = sent.length;
  await page.click('[data-op="move-no"]');
  await page.waitForTimeout(1200);
  const afterNo = (await projOf()).find((p) => p.id === browserProj.id);
  check(area1Id && !sent.slice(noAt).some((r) => r.url.includes("/places") && (r.url + r.body).includes(area1Id)) && !accountPlaces(uid).some((r) => r.id === area1Id)
    && afterNo.places.length === browserProj.places.length && afterNo.offered?.[`user:${uid}`]?.answer === "no" && !afterNo.moved,
    `${label}: "Keep them in this browser" moves nothing, keeps the project whole and remembers the answer for this account`);
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw && window.__ws.places.size >= 2, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  check(await page.locator(".move-offer").count() === 0, `${label}: after a "no", a reload doesn't ask again`);
  // A secured place in the browser project, to be moved without its yes (it must stay in this browser).
  await page.evaluate(({ id, f }) => new Promise((ok) => { const q = indexedDB.open("tobler"); q.onsuccess = () => { const st = q.result.transaction("projects", "readwrite").objectStore("projects"); const g = st.get(id); g.onsuccess = () => { const pr = g.result; pr.places.push({ id: "00000000-0000-4000-8000-0000000000aa", name: "Org browser", alias: "Area 7", feature: f, status: "accepted", edits: [], origin: { method: "service", features: [{ label: "Site 9" }], service: { url: "https://services.arcgis.com/SECRETORG/arcgis/rest/services/S/FeatureServer/0", host: "services.arcgis.com", layer: "Sites", secured: true } } }); st.put(pr).onsuccess = () => ok(); }; }; }), { id: browserProj.id, f: SITE });
  await openSettings();
  const line = await page.locator("#account .move-line").textContent().catch(() => "");
  check(await page.locator("#account .move-line").isVisible() && /1 project in this browser isn't in your account/.test(line),
    `${label}: Settings → Account says what's still in this browser (${line.trim()})`);
  // Working set, step 7 (19 Dec): a project the person named "Garvary", which the account already has live, holding a
  // live site with an archived screen and an archived site. Moved as they are, after the same-name question.
  const garvRun = { tobler_run: { place_id: "00000000-0000-4000-8000-0000000000c1", id: "R1", note: "archived in the browser" } };
  const garvHash = await runHash(garvRun);
  const ARCH = "2026-12-16T10:00:00.000Z";
  sql.prepare("INSERT INTO projects (id, user_id, name, created_at) VALUES (?, ?, ?, ?)").run("t_accountgarvary", uid, "Garvary", "2026-12-15T00:00:00Z");
  await page.evaluate(({ f, hash, run, at }) => new Promise((ok) => { const q = indexedDB.open("tobler"); q.onsuccess = () => {
    q.result.transaction("projects", "readwrite").objectStore("projects").put({ id: "p-garvary-t7aaa", name: "Garvary", named: true, created_at: "2026-12-16T09:00:00Z", updated_at: "2026-12-16T10:00:00Z", counts: {},
      places: [{ id: "00000000-0000-4000-8000-0000000000c1", name: "Garvary field", alias: "Area 21", feature: f, status: "accepted", edits: [], origin: { method: "drawn" }, runs_archived: [hash] },
        { id: "00000000-0000-4000-8000-0000000000c2", name: "Garvary old", alias: "Area 22", feature: f, status: "accepted", edits: [], origin: { method: "drawn" }, archived_at: at }],
      runs: [run] }).onsuccess = () => ok(); }; }), { f: SITE, hash: garvHash, run: garvRun, at: ARCH });
  await page.click('[data-op="account-move"]');
  await panel();
  await page.waitForSelector(".move-offer [data-secured]", { timeout: 10000 });
  const clash = await page.evaluate(() => { const q = document.querySelector('.move-offer .move-clash[data-project="p-garvary-t7aaa"]');
    return q && { text: q.textContent, merge: q.querySelector('input[value="merge"]').checked, second: q.querySelector('input[value="second"]').checked }; });
  const cardText = await page.locator(".move-offer").textContent();
  check(clash && /already has a project called Garvary/.test(clash.text) && /Garvary \(2\)/.test(clash.text) && clash.merge && !clash.second && /1 archived; it stays archived/.test(cardText),
    `${label}: step 7: a named project whose name the account has is asked in the card, into it ticked (${clash?.text}; ${/Garvary[^.]*archived[^)]*\)/.exec(cardText)?.[0]})`);
  await page.click('.move-offer .move-clash input[value="second"]');
  const securedBox = await page.locator(".move-offer [data-secured]").isChecked();
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => { const r = document.querySelector(".move-offer").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });
  check(seen, `${label}: asked again, the card is in view`);
  await page.screenshot({ path: `/tmp/signin-${label}-move-again.png` });
  await page.locator(".move-offer").screenshot({ path: `/tmp/signin-${label}-move-again-card.png` }).catch(() => {});
  check(!securedBox && /secured service/.test(await page.locator(".move-offer").textContent()), `${label}: asked again from Settings, the secured place has its own yes, unticked`);
  // 2e, set up: a project this account moved earlier, holding a site the account doesn't have and a copy of Area 2 with
  // a screen the account doesn't have. Neither can be confirmed, so the cleanup must leave both.
  const area2Id = accountPlaces(uid).find((r) => r.name === "Area 2").id;
  const area2Body = bodyOf(accountPlaces(uid).find((r) => r.name === "Area 2"));
  const ghostId = "00000000-0000-4000-8000-0000000000bb";
  const unconfirmed = { id: "p-unconfirmed", name: "Unconfirmed", created_at: "2026-12-18T09:00:00Z", updated_at: "2026-12-18T09:00:00Z", counts: {},
    places: [{ id: ghostId, name: "Never arrived", alias: "Area 9", feature: SITE, status: "accepted", edits: [], origin: { method: "drawn" }, moved_at: "2026-12-18T09:00:00Z", moved_to: "account" },
      { id: area2Id, name: "Area 2", feature: area2Body.feature, status: "accepted", edits: [], origin: { method: "drawn" }, moved_at: "2026-12-18T09:00:00Z", moved_to: "account" }],
    runs: [{ tobler_run: { place_id: area2Id, note: "a screen the account never got" } }],
    moved: { at: "2026-12-18T09:00:00Z", account: `user:${uid}`, places: 2, stayed: [] } };
  await page.evaluate((pr) => new Promise((ok) => { const q = indexedDB.open("tobler"); q.onsuccess = () => { q.result.transaction("projects", "readwrite").objectStore("projects").put(pr).onsuccess = () => ok(); }; }), unconfirmed);
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), page.click('[data-op="move-yes"]')]);
  await page.waitForFunction(() => window.__ws?.draw && [...window.__ws.places.values()].some((p) => p.name === "Area 1"), null, { timeout: 40000 });
  await page.waitForTimeout(1200);
  const moved1 = accountPlaces(uid).find((r) => r.id === area1Id);
  const movedBody = moved1 && bodyOf(moved1);
  const onPage = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name), runs: [...window.__ws.runs.values()].map((e) => e.record.tobler_run?.place_id) }));
  check(moved1 && JSON.stringify(movedBody.feature.geometry) === JSON.stringify(SITE.geometry) && movedBody.runs.length >= 1 && onPage.runs.includes(area1Id),
    `${label}: after the yes and a reload, the moved site opens from the account with its screen (${onPage.names.join(", ")}; ${movedBody?.runs?.length} screen kept)`);
  // Step 7: the project as a row, a second "Garvary (2)" by the person's choice; archived state as it was.
  const projRows = sql.prepare("SELECT id, name, archived_at FROM projects WHERE user_id = ?").all(uid);
  const garv2 = projRows.find((x) => x.id === "t_garvary-t7aaa");
  const rowOf = (id) => accountPlaces(uid).find((x) => x.id === id);
  const gField = rowOf("00000000-0000-4000-8000-0000000000c1"), gOld = rowOf("00000000-0000-4000-8000-0000000000c2");
  const fieldBody = gField && bodyOf(gField), oldBody = gOld && bodyOf(gOld);
  const a1Tags = bodyOf(accountPlaces(uid).find((x) => x.id === area1Id)).tags || [];
  check(garv2?.name === "Garvary (2)" && fieldBody?.tags?.[0] === garv2.id && oldBody?.tags?.[0] === garv2.id && projRows.filter((x) => x.name === "Garvary").length === 1
    && a1Tags.length === 1 && projRows.some((x) => x.id === a1Tags[0] && x.name === browserProj.name),
    `${label}: step 7: each browser project arrives as a project row by its own id, its sites tagged with it ("${garv2?.name}"; Area 1 in "${projRows.find((x) => x.id === a1Tags[0])?.name}"; rows ${projRows.map((x) => x.name).join(", ")})`);
  check(oldBody?.archived_at === ARCH && fieldBody?.runs_archived?.[0] === garvHash && fieldBody.runs.includes(garvHash) && !onPage.names.includes("Garvary old") && onPage.names.includes("Garvary field"),
    `${label}: step 7: an archived site and an archived screen move as they are; the archived site isn't opened (${onPage.names.join(", ")})`);
  // 2e. The moved copy leaves this browser once the account is read back; what can't be confirmed stays.
  const cleanStart = Date.now();
  while (Date.now() - cleanStart < 20000 && (await projOf().catch(() => [])).some((p) => p.id === browserProj.id) && !consoleLines.length) await page.waitForTimeout(400);
  await page.waitForTimeout(300);
  const afterClean = await projOf();
  const readBack = sent.filter((r) => r.method === "GET" && r.url.includes(`/places/${area1Id}`));
  check(!afterClean.some((p) => p.id === browserProj.id) && readBack.some((r) => r.url.includes("/runs/")),
    `${label}: once the account was read back (the site and its screen), the moved project is deleted from this browser (${afterClean.map((p) => p.id).join(", ")}${afterClean.some((p) => p.id === browserProj.id) ? `; left: ${JSON.stringify(afterClean.find((p) => p.id === browserProj.id).places.map((p) => [p.name, p.moved_at, p.moved_to]))} runs ${afterClean.find((p) => p.id === browserProj.id).runs.map((r) => r.tobler_run?.place_id?.slice(0, 6)).join(",")} account ${JSON.stringify(bodyOf(accountPlaces(uid).find((r) => r.id === area1Id)).runs)} console ${consoleLines.join(" | ")} after ${Date.now() - cleanStart} ms` : ""})`);
  check(!afterClean.some((p) => p.id === "p-garvary-t7aaa"), `${label}: step 7: cleanMoved counts the archived screen as in the account, so the moved Garvary copy is cleared too`);
  const still = afterClean.find((p) => p.id === "p-unconfirmed");
  check(still && still.places.length === 2 && still.runs.length === 1 && still.moved && still.places.every((p) => p.moved_at),
    `${label}: a moved site the account doesn't hold, and one whose screen it doesn't hold, stay in this browser as they were`);
  check(((await projOf()).find((p) => p.id === "account-local")?.places || []).some((p) => p.name === "Org browser"), `${label}: account-local is untouched`);
  check(!accountPlaces(uid).some((r) => r.name === "Org browser") && onPage.names.includes("Org browser")
    && ((await projOf()).find((p) => p.id === "account-local")?.places || []).some((p) => p.name === "Org browser"),
    `${label}: the secured place without its yes stays in this browser (shown, not in the account)`);
  check(await page.locator(".move-offer").count() === 0 && !(await page.locator("#account .move-line").isVisible()), `${label}: once moved, nothing more is offered`);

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
  await page.waitForEvent("load", { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const outAt = sent.length;
  await panel();
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 3", status: "accepted", origin: { method: "drawn" } }), SITE);
  await page.waitForTimeout(1500);
  const afterOut = await page.evaluate(() => [...window.__ws.places.values()].map((p) => p.name));
  check(!afterOut.includes("Area 2") && !afterOut.includes("Area 1") && !sent.slice(outAt).some((r) => r.url.includes("/places")),
    `${label}: signed out again, the account's places leave the page and nothing goes to /places (${afterOut.join(", ") || "no places"})`);
  const offerBack = await page.locator(".resume").count();
  // The library (19 Dec) says which projects are in the account; they aren't listed to open.
  await page.evaluate(() => window.__toblerLibrary.open());
  await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
  const lib = await page.evaluate(() => ({ moved: document.querySelector("#library .lib-moved")?.textContent || "", side: [...document.querySelectorAll("#library .lib-pick .name")].map((x) => x.textContent) }));
  await page.evaluate(() => window.__toblerLibrary.close());
  const movedName = /In your account: ([^(]+) \(/.exec(lib.moved)?.[1]?.trim();
  check(offerBack === 0 && /In your account: .+since .+Sign in to open/.test(lib.moved) && movedName && !lib.side.includes(movedName),
    `${label}: signed out, the moved project isn't offered back; the library says it's in the account and doesn't list it to open (${lib.moved || "nothing said"}; ${lib.side.join(", ")})`);
  // 5. Sign in again and delete the account.
  await openSignIn();
  await page.fill("#account-email", `rob+${label}@example.com`);
  const before5 = outbox.length;
  await page.click('[data-op="account-link"]');
  await page.waitForFunction(() => /on its way/.test(document.getElementById("signin-status").textContent), null, { timeout: 5000 });
  // Rob's case (20 Dec): Settings closed, off to the email, back to this tab. Coming back opens Settings at the code box.
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("signin").open, null, { timeout: 5000 });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(() => document.getElementById("signin").open && document.activeElement?.id === "account-code", null, { timeout: 5000 }).catch(() => {});
  check(await page.evaluate(() => document.getElementById("signin").open && document.activeElement?.id === "account-code" && /to sign in this window/.test(document.getElementById("signin-status").textContent)),
    `${label}: back in the tab after asking for an email, the sign-in box opens at the code by itself`);
  // This time by the email's code, typed in this window (the case where the link would open elsewhere): it signs this
  // window in and reloads it, with no link opened.
  const code5 = /type this code in the Tobler window where you asked: (\d{6})/.exec(outbox[before5].text)[1];
  await page.fill("#account-code", code5 === "000000" ? "111111" : "000000");
  await page.click('[data-op="account-code"]');
  await page.waitForFunction(() => /isn't right/.test(document.getElementById("signin-status").textContent), null, { timeout: 5000 });
  const wrongSaid = await page.locator("#signin-status").textContent();
  await page.fill("#account-code", code5);
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), page.click('[data-op="account-code"]')]);
  check(/4 tries left/.test(wrongSaid) && (await page.evaluate(async () => (await (await fetch("/auth/me")).json()).signed_in)),
    `${label}: a wrong code says how many tries are left; the right one signs this window in and reloads it (${wrongSaid.slice(0, 60)})`);
  await page.waitForFunction(() => window.__ws?.draw && [...window.__ws.places.values()].some((p) => p.name === "Area 2"), null, { timeout: 40000 });
  await page.waitForTimeout(1200);
  // A share link the account made, as tobler-web's /runs notes it when signed in.
  runObjects.set("web/sharedbyrob", "code");
  sql.prepare("INSERT INTO share_links (object, user_id, made_at) VALUES (?, ?, ?)").run("web/sharedbyrob", uid, new Date().toISOString());
  // Another account's place and link, which must be untouched.
  sql.prepare("INSERT OR IGNORE INTO users (id, email, created_at) VALUES ('u_other000000000000000001', 'other@example.com', '2026-12-18T00:00:00Z')").run();
  sql.prepare("INSERT OR IGNORE INTO places (id, name, version, body_key, created_at, updated_at) VALUES ('pl_other00000000000000001', 'Other', 1, 'p/pl_other00000000000000001/v1-x.json', '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z')").run();
  sql.prepare("INSERT OR IGNORE INTO tuples (object, relation, subject, created_at) VALUES ('place:pl_other00000000000000001', 'owner', 'user:u_other000000000000000001', '2026-12-18T00:00:00Z')").run();
  objects.set("p/pl_other00000000000000001/v1-x.json", "{}");
  runObjects.set("web/sharedbyother", "code");
  sql.prepare("INSERT OR IGNORE INTO share_links (object, user_id, made_at) VALUES ('web/sharedbyother', 'u_other000000000000000001', '2026-12-18T00:00:00Z')").run();
  await openSettings();
  await page.click('[data-op="account-delete"]');
  await page.waitForSelector("#account-delete[open]");
  await page.waitForFunction(() => /1 share link/.test(document.querySelector("#account-delete .del-links").textContent), null, { timeout: 5000 }).catch(() => {});
  const dlgText = await page.locator("#account-delete").textContent();
  const goBtn = page.locator('[data-op="account-delete-go"]');
  check(/can't be undone/.test(dlgText) && /15 sites/.test(dlgText) /* Area 2, Org site, Area 1 moved in, the desk site (F102), the older site (slim-first), 8 fillers (the working set's 12) and step 7's two Garvary sites */ && /1 share link/.test(dlgText) && await goBtn.isDisabled()
    && await page.locator("#account-delete .local-line").isVisible() && !(await page.locator('#account-delete input[name="clearLocal"]').isChecked()),
    `${label}: the dialog says what goes (${(/Your [^.]*sites[^.]*\./.exec(dlgText) || [""])[0]}), shows the browser's own copy unticked, and waits for the email`);
  await page.screenshot({ path: `/tmp/signin-${label}-delete.png` });
  await page.fill("#account-delete-email", "someone@else.com");
  check(await goBtn.isDisabled(), `${label}: another email doesn't enable the delete`);
  await page.fill("#account-delete-email", `ROB+${label}@example.com`);
  const delAt = sent.length;
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), goBtn.click()]);
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const me5 = await page.evaluate(() => fetch("/auth/me").then((r) => r.json()));
  const cookie5 = (await ctx.cookies(BASE)).find((x) => x.name === COOKIE);
  check(me5.signed_in === false && !cookie5, `${label}: deleting the account signs the page out and clears the cookie`);
  // Nothing of the account in D1 or R2 but its log days and the deletion row (the logs wait for the release's store).
  const tables = sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  const marks = [uid, `rob+${label}@example.com`, area1Id, area2Id, org?.id].filter(Boolean);
  const leftRows = [];
  for (const t of tables) for (const row of sql.prepare(`SELECT * FROM ${t}`).all()) if (marks.some((m) => JSON.stringify(row).includes(m))) leftRows.push(t);
  const leftR2 = [...objects.keys()].filter((k) => marks.some((m) => k.includes(m))).concat(runObjects.has("web/sharedbyrob") ? ["web/sharedbyrob"] : []);
  check(leftR2.length === 0 && leftRows.length && leftRows.every((t) => t === "log_days" || t === "account_deletions"),
    `${label}: nothing of the account in R2, and in D1 only its log days and deletion row, waiting for the log store (${[...new Set(leftRows)].join(", ")}; R2 ${leftR2.length})`);
  check(objects.has("p/pl_other00000000000000001/v1-x.json") && runObjects.has("web/sharedbyother") && sql.prepare("SELECT 1 FROM tuples WHERE object = 'place:pl_other00000000000000001'").get(),
    `${label}: another account's place and link are untouched`);
  const shown5 = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name), notes: [...document.querySelectorAll(".msg.note")].map((n) => n.textContent).join(" ") }));
  check(!shown5.names.some((n) => ["Area 1", "Area 2", "Org site", "Org browser"].includes(n)) && /account was deleted/.test(shown5.notes)
    && !sent.slice(delAt).some((r) => r.url.startsWith(`${BASE}/places`)),
    `${label}: after the reload the page is signed out, with nothing from the account on it and one line saying so (${shown5.names.join(", ") || "no places"}; ${shown5.notes.slice(0, 160)}${sent.slice(delAt).filter((r) => r.url.startsWith(`${BASE}/places`)).map((r) => `; ${r.method} ${r.url.slice(BASE.length)}`).join("")})`);
  await page.screenshot({ path: `/tmp/signin-${label}-deleted.png` });
  const projs5 = await projOf();
  const kept5 = projs5.find((p) => p.name === "Saved from your deleted account");
  const unc5 = projs5.find((p) => p.id === "p-unconfirmed");
  check(kept5 && kept5.places.some((p) => p.name === "Org browser") && !projs5.some((p) => p.id === "account-local")
    && unc5 && !unc5.moved && unc5.places.every((p) => !p.moved_at) && projs5.every((p) => !p.offered?.[`user:${uid}`]),
    `${label}: what this browser kept for the account is an ordinary project now, and the unconfirmed copy is unmarked (${projs5.map((p) => p.name).join(", ")})`);
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  const again5 = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name), note: [...document.querySelectorAll(".msg.note")].some((n) => /account was deleted/.test(n.textContent)) }));
  check(!again5.names.length && !again5.note, `${label}: another reload: still signed out, nothing from the account, the line said once`);
  check(errors.length === 0, `${label}: no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
