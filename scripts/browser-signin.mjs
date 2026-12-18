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
//   4. Sign out ends it, and the page reloads without the account's places; signed out, no request goes to /places.
//      Desktop and phone screenshots of the dialog in /tmp.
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
import { handlePlaces } from "../web/accounts/places.mjs";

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
  // A reload opens the account's places and the screen.
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw && window.__ws.places.size >= 2, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  const back = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name), runs: window.__ws.runs.size, note: [...document.querySelectorAll(".msg.note")].map((n) => n.textContent).join(" ") }));
  check(back.names.includes("Area 2") && back.names.includes("Org site") && back.runs >= 1 && /from your account/.test(back.note),
    `${label}: a reload opens the account's places and screen (${back.names.join(", ")}; ${back.runs} run)`);
  const versionsBefore = JSON.stringify(accountPlaces(uid).map((r) => r.version));
  await page.waitForTimeout(1500);
  check(JSON.stringify(accountPlaces(uid).map((r) => r.version)) === versionsBefore, `${label}: opening the account's places writes nothing back`);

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
  await page.click('[data-op="account-move"]');
  await panel();
  await page.waitForSelector(".move-offer [data-secured]", { timeout: 10000 });
  const securedBox = await page.locator(".move-offer [data-secured]").isChecked();
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => { const r = document.querySelector(".move-offer").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });
  check(seen, `${label}: asked again, the card is in view`);
  await page.screenshot({ path: `/tmp/signin-${label}-move-again.png` });
  await page.locator(".move-offer").screenshot({ path: `/tmp/signin-${label}-move-again-card.png` }).catch(() => {});
  check(!securedBox && /secured service/.test(await page.locator(".move-offer").textContent()), `${label}: asked again from Settings, the secured place has its own yes, unticked`);
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), page.click('[data-op="move-yes"]')]);
  await page.waitForFunction(() => window.__ws?.draw && [...window.__ws.places.values()].some((p) => p.name === "Area 1"), null, { timeout: 40000 });
  await page.waitForTimeout(1200);
  const moved1 = accountPlaces(uid).find((r) => r.id === area1Id);
  const movedBody = moved1 && bodyOf(moved1);
  const onPage = await page.evaluate(() => ({ names: [...window.__ws.places.values()].map((p) => p.name), runs: [...window.__ws.runs.values()].map((e) => e.record.tobler_run?.place_id) }));
  check(moved1 && JSON.stringify(movedBody.feature.geometry) === JSON.stringify(SITE.geometry) && movedBody.runs.length >= 1 && onPage.runs.includes(area1Id),
    `${label}: after the yes and a reload, the moved site opens from the account with its screen (${onPage.names.join(", ")}; ${movedBody?.runs?.length} screen kept)`);
  const marked = (await projOf()).find((p) => p.id === browserProj.id);
  check(marked && marked.moved?.at && marked.places.length === browserProj.places.length + 1 && marked.places.every((p) => p.moved_at),
    `${label}: the browser keeps the project, marked as moved, nothing deleted (${marked?.places.length} places)`);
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
  const listed = await page.evaluate(() => [...document.querySelectorAll(".open-project")].map((b) => ({ text: b.textContent, disabled: b.disabled })));
  check(offerBack === 0 && listed.some((b) => /In your account since/.test(b.text) && b.disabled),
    `${label}: signed out, the moved project isn't offered back and is listed as in the account, not openable (${listed.map((b) => b.text).join(" | ") || "nothing listed"})`);
  check(errors.length === 0, `${label}: no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
