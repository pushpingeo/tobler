// Kept work (25 Dec; design: the claude.ai project's claude/state-tests-design-2026-12-25.md): is a change lost, or put in
// the wrong account, when two workspaces are open at once, a page is left mid-save, or the account changes under one?
// The other browser checks drive one page at a time. Each step reads what's stored, not only what the page shows.
//   S1. Signed out, two tabs: a save from the older tab leaves the newer tab's changes alone: a name, an outline, an
//       analysis. The same site changed in both is asked about, in view, and nothing of it is written until it's answered.
//       A site deleted in one tab stays deleted, and the other says a change to it isn't kept. Opening writes nothing.
//   S2. A change made just before leaving the page is there on coming back: a reload, another page, a closed tab; a big
//       project; a removal; an Undo. Signed out and signed in. And switching tabs signed in raises no false "changed elsewhere".
//   S3. One account on two devices: an analysis made on a page whose site has since changed elsewhere is still kept.
//   S4. Another tab signs out and in as someone else: nothing from the page left open goes into that account, the page
//       says so, and signing back in saves it.
//   S5. A note and a link on a site (js/sitenote.js), written on its card: kept signed out and signed in, through a reload and a
//       second tab, and in Download data from the Data tab and from the report as a page of its own; not in Copy link's page.
// KNOWN holds the steps that fail today because of a fault that's listed and not fixed yet. They print as KNOWN and don't
// fail the check; one that starts passing does, so the list can only shrink with the fix. (Test runners call this xfail.)
// The page is served as https://beta.asktobler.com from the repo, by a server here; /auth, /places, /projects and /working-set answered by
// tobler-web's own code on node:sqlite, R2 as a Map, the mailer faked. No model, no publisher, no cost.
// Run: node --import ./scripts/route-local.mjs scripts/browser-state.mjs [chrome path] [S1 S2 …]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync, mkdtempSync } from "node:fs";
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { extname } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { headersFor } from "./web-headers.mjs";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handlePlaces, putPlace } from "../web/accounts/places.mjs";
import { handleProjects, putWorkingSet } from "../web/accounts/projects.mjs";

const KNOWN = { S3: "F161" };

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const ONLY = process.argv.slice(3);
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const BASE = "https://beta.asktobler.com";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown", ".geojson": "application/json", ".txt": "text/plain" };
const results = [];
const say = (line) => { results.push(line); console.log(line); };
const check = (ok, what) => say(`${ok ? "PASS" : "FAIL"} ${what}`);
/** A step that a listed fault breaks today: KNOWN while it fails, FAIL once it passes (take it off the list). */
const known = (step, ok, what) => {
  const fault = KNOWN[step];
  if (!fault) return check(ok, what);
  say(ok ? `FAIL ${what} (passes now: take ${step} off KNOWN and close ${fault})` : `KNOWN ${fault} ${what}`);
};

// ---- tobler-web's accounts on node:sqlite ---------------------------------------------------------------------------
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(`${ROOT}/web/accounts/schema.sql`, "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? {} : null), put: async (k, v) => { objects.set(k, String(v)); }, delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
};
const outbox = [];
const mailer = { send: async (m) => { outbox.push(m); } };
const sent = []; // every request about the account: { method, path, status }
// A real server, not Playwright's routes: a request made as a page unloads never reaches a route, so what the page sends
// on leaving looked lost when it wasn't (25 Dec). HTTPS, for the session cookie, with a certificate made here for the run.
async function answer(req, res) {
  const u = new URL(req.url, BASE);
  const own = u.pathname.startsWith("/auth/") ? (q) => handleAuth(q, { db, mailer, limiter: null, now: Date.now() })
    : /^\/places(\/|$)/.test(u.pathname) ? (q) => handlePlaces(q, { db, bucket })
    : /^\/(projects(\/|$)|working-set$)/.test(u.pathname) ? (q) => handleProjects(q, { db, bucket }) : null;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (own) {
    const headers = new Headers(Object.entries(req.headers).filter(([k]) => !k.startsWith(":")).map(([k, v]) => [k, String(v)]));
    const r = await own(new Request(u, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) }));
    sent.push({ method: req.method, path: u.pathname, status: r.status });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  if (u.pathname === "/logs") { res.writeHead(200, { "content-type": "application/json" }); return res.end('{"ok":true}'); }
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  try { const body = await readFile(ROOT + p); res.writeHead(200, { ...headersFor(p), "content-type": TYPES[extname(p)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
}
const certs = mkdtempSync(`${tmpdir()}/state-cert-`);
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=beta.asktobler.com", "-keyout", `${certs}/key.pem`, "-out", `${certs}/cert.pem`], { stdio: "ignore" });
const server = createServer({ key: readFileSync(`${certs}/key.pem`), cert: readFileSync(`${certs}/cert.pem`) }, (req, res) => answer(req, res).catch((e) => { console.error("server:", e.message); if (!res.headersSent) res.writeHead(500); res.end(); }));
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
/** An account, signed in: { uid, subject, email, cookie }. */
function account(name) {
  const uid = `u_state${name}`.padEnd(24, "0").slice(0, 24), token = createHash("sha256").update(`state ${name}`).digest("base64url").slice(0, 43), now = new Date().toISOString();
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(uid, `${name}@example.com`, now);
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(createHash("sha256").update(token).digest("hex"), uid, now, new Date(Date.now() + 864e5).toISOString());
  return { uid, subject: `user:${uid}`, email: `${name}@example.com`, cookie: { name: COOKIE, value: token, url: BASE, httpOnly: true, secure: true, sameSite: "Lax" } };
}
const heldBy = (a) => sql.prepare("SELECT p.name FROM places p JOIN tuples t ON t.object = 'place:' || p.id WHERE t.subject = ? AND p.deleted_at IS NULL ORDER BY p.name").all(a.subject).map((r) => r.name);
const bodyOf = (id) => JSON.parse(objects.get(sql.prepare("SELECT body_key FROM places WHERE id = ?").get(id).body_key));

// ---- sites and an analysis ------------------------------------------------------------------------------------------
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const square = (i) => { const x = r6(-3.6 + i * 0.03), y = 55.97; return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [r6(x + 0.01), y], [r6(x + 0.01), r6(y + 0.01)], [x, r6(y + 0.01)], [x, y]]] } }; };
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const snap = (id, i, name) => ({ id, name, alias: `Area ${i}`, kind: "Area", feature: square(i), status: "accepted", origin: { method: "drawn" }, edits: [] });
const REC = (({ record, ...r }) => record || r)(JSON.parse(readFileSync(new URL("../test/fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8")));
const runOn = (placeId, id, i, at) => { const r = structuredClone(REC); Object.assign(r.tobler_run, { id, place_id: placeId, started_at: at, finished_at: at }); for (const f of r.features) if (f.properties.role === "site") f.geometry = square(i).geometry; return r; };
const T1 = "2026-12-18T10:00:00.000Z", T2 = "2026-12-18T11:00:00.000Z";

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", `--host-resolver-rules=MAP beta.asktobler.com:443 127.0.0.1:${server.address().port}`, "--ignore-certificate-errors", "--no-proxy-server"] });
const errors = [];
async function device(viewport, who = null) {
  const ctx = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
  await ctx.route(/openfreemap|nominatim|wikidata|overpass|tobler-api|noaa|emodnet|versatiles/, (r) => r.abort());
  if (who) await ctx.addCookies([who.cookie]);
  return ctx;
}
async function open(ctx, n = 0) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/`);
  await ready(page, n);
  return page;
}
const ready = async (page, n = 0) => { await page.waitForFunction((k) => window.__ws?.draw && window.__ws.places.size >= k && !window.__ws.project()?.restoring, n, { timeout: 60000 }); await page.waitForTimeout(1000); };
const resume = async (page, n) => { await page.waitForSelector(".resume [data-op='resume']", { timeout: 30000 }); await page.click(".resume [data-op='resume']"); await ready(page, n); };
// The tab being worked in is in front: one behind draws no frames, and a change is saved after the next one.
const rename = async (page, from, to) => { await page.bringToFront(); return renameBehind(page, from, to); };
const renameBehind = (page, from, to) => page.evaluate(([a, b]) => { window.__ws.host.renamePlace(a, b); }, [from, to]);
const stored = (page) => page.evaluate(async () => (await (await import("/js/projectstore.js")).allProjects()).flatMap((p) => p.places.map((x) => ({ name: x.name, first: x.feature.geometry.coordinates[0][0] }))));
const names = async (page) => (await stored(page)).map((p) => p.name).sort().join();
const said = (page) => page.evaluate(() => document.querySelector("#conversation").innerText);
/** Wait until fn() is true, up to `ms`; → whether it was. A step waits for what it's about, not for a set time. */
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await new Promise((ok) => setTimeout(ok, 150)); } return !!(await fn()); };
/** Everything stored signed out, as one text. */
const raw = (page) => page.evaluate(async () => JSON.stringify(await (await import("/js/projectstore.js")).allProjects()));
const firstX = (page, name) => page.evaluate(async (n) => (await (await import("/js/projectstore.js")).allProjects()).flatMap((p) => p.places).find((x) => x.name === n)?.feature.geometry.coordinates[0][0][0], name);
const reshape = async (page, name, i) => { await page.bringToFront(); return page.evaluate(async ([n, f]) => { const P = await import("/js/ws/places.js"); P.applyGeometry([...window.__ws.places.values()].find((p) => p.name === n), f, "outline edited"); window.__ws.changed("places"); }, [name, square(i)]); };
const addSite = (page, id, i, name) => page.evaluate(async ({ id, f, name }) => { const P = await import("/js/ws/places.js"); P.addShape(id, f.geometry, "polygon"); P.newPlace(id, f, { status: "accepted", origin: { method: "drawn" }, name }); window.__ws.changed("places"); }, { id, f: square(i), name });
const ring = (i, n) => { const [x, y] = square(i).geometry.coordinates[0][0]; const at = Array.from({ length: n }, (_, k) => [+(x + 0.005 + 0.004 * Math.cos(2 * Math.PI * k / n)).toFixed(9), +(y + 0.005 + 0.004 * Math.sin(2 * Math.PI * k / n)).toFixed(9)]); return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...at, at[0]]] } }; };
/** The tab goes out of sight, or comes back: headless pages are always "visible", so the page is told. */
const hide = (page, on) => page.evaluate((h) => { Object.defineProperty(document, "hidden", { value: h, configurable: true }); Object.defineProperty(document, "visibilityState", { value: h ? "hidden" : "visible", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, on);
/** In view, not only on the page: a warning once passed here while scrolled out of sight. */
const cardInView = (page, css) => page.evaluate((q) => { const c = [...document.querySelectorAll(q)].at(-1), box = document.querySelector("#conversation"); if (!c) return false; const r = c.getBoundingClientRect(), b = box.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.height > 0 && r.top >= b.top - 1 && r.bottom <= Math.min(b.bottom, innerHeight) + 1 && c.contains(at); }, css);
const seedBrowser = async (ctx, { big = false, grid = true } = {}) => {
  const page = await open(ctx);
  await page.evaluate(async (pr) => { await (await import("/js/projectstore.js")).saveProject(pr); localStorage.setItem("tobler.project", pr.id); localStorage.setItem("tobler.working-set", JSON.stringify(pr.places.map((x) => x.id))); },
    { id: "p1", name: "Linlithgow", named: true, created_at: T1, updated_at: T1, counts: { Area: 2 }, places: [snap(uuid(1), 1, "Alpha"), snap(uuid(2), 2, "Beta")], runs: [1, ...(big ? [2, 3, 4] : [])].map((n) => { const r = runOn(uuid(1), `R${n}`, 1, T1); if (!grid) delete r.tobler_run.presentation_crs; return r; }) });
  await page.reload();
  await ready(page);
  await resume(page, 2);
  return page;
};

let made = 100; // place ids are global: each step makes its own
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const run = (step) => (!ONLY.length || ONLY.includes(step)) && (label === "desktop" || step !== "S3");

  if (run("S1")) {
    let ctx = await device(viewport);
    let a = await seedBrowser(ctx), b = await open(ctx);
    await resume(b, 2);
    const before = await raw(a);
    await a.reload(); await ready(a); await resume(a, 2); await a.waitForTimeout(1500);
    check((await raw(a)) === before, `${label}, S1: opening the sites again writes nothing`);
    await rename(a, "Alpha", "Alpha north");
    await a.evaluate(() => { const e = [...window.__ws.runs.values()][0]; e.record.tobler_run.probe = "from A"; window.__ws.changed("runs"); });
    check(await until(async () => (await names(a)) === "Alpha north,Beta" && /from A/.test(await raw(a))), `${label}, S1: the newer tab's rename and its change to an analysis are kept (${await names(a)})`);
    await rename(b, "Beta", "Beta south");
    await until(async () => /Beta south/.test(await names(b)));
    known("S1", (await names(b)) === "Alpha north,Beta south", `${label}, S1: a rename in the older tab keeps both changes (${await names(b)})`);
    check(/from A/.test(await raw(b)), `${label}, S1: and leaves the analysis as the newer tab saved it`);
    await reshape(a, "Alpha north", 7);
    check(await until(async () => (await firstX(a, "Alpha north")) === square(7).geometry.coordinates[0][0][0]), `${label}, S1: the newer tab's outline is kept`);
    await rename(b, "Beta south", "Beta");
    await until(async () => /Beta$/.test(await names(b)));
    check((await firstX(b, "Alpha north")) === square(7).geometry.coordinates[0][0][0], `${label}, S1: and stays after the older tab saves again`);
    await b.evaluate(async (id) => { const L = await import("/js/ws/workingset.js"); await L.putAwaySite(id); await L.openSite(id); }, uuid(1));
    await rename(b, "Alpha north", "Alpha west");
    check(await until(async () => (await names(b)) === "Alpha west,Beta"), `${label}, S1: a site closed and opened again in the older tab has the newer changes, and saves (${await names(b)})`);
    check(!(await b.$(".kept-note")), `${label}, S1: nothing is asked when different sites were changed`);
    await ctx.close();

    // The same site in both tabs, answered each way.
    for (const pick of ["clash-here", "clash-saved"]) {
      ctx = await device(viewport);
      a = await seedBrowser(ctx); b = await open(ctx);
      await resume(b, 2);
      await b.evaluate(() => { for (let i = 0; i < 30; i++) { const p = document.createElement("p"); p.textContent = `Line ${i}`; document.querySelector("#conversation").append(p); } document.querySelector("#conversation").scrollTop = 0; });
      await rename(a, "Alpha", "Alpha north");
      await until(async () => /north/.test(await names(a)));
      await reshape(b, "Alpha", 8); await rename(b, "Beta", "Beta south");
      check(await until(async () => !!(await b.$('.kept-note [data-op="clash-here"]'))) && await until(() => cardInView(b, ".kept-note"), 4000), `${label}, S1: the same site changed in both tabs is asked about, in view`);
      check((await names(b)) === "Alpha north,Beta south" && (await firstX(b, "Alpha north")) === square(1).geometry.coordinates[0][0][0], `${label}, S1: until it's answered the first save stands, and the other site is saved (${await names(b)})`);
      if (pick === "clash-here") {
        check(/with a different outline/.test(await said(b)), `${label}, S1: and it says the outline differs`);
        await b.screenshot({ path: `/tmp/state-${label}-clash.png` });
        await b.evaluate(async (id) => { const L = await import("/js/ws/workingset.js"); await L.putAwaySite(id); }, uuid(1));
        check(await b.evaluate((id) => window.__ws.places.has(id), uuid(1)) && /Choose which version of Alpha/.test(await said(b)), `${label}, S1: closing the site first is refused, and says why`);
      }
      await b.click(`.kept-note [data-op="${pick}"]`);
      if (pick === "clash-here") check(await until(async () => (await names(b)) === "Alpha,Beta south" && (await firstX(b, "Alpha")) === square(8).geometry.coordinates[0][0][0]), `${label}, S1: "Save this page's" saves this page's (${await names(b)})`);
      else {
        check(await until(() => b.evaluate(() => [...window.__ws.places.values()].map((p) => p.name).sort().join() === "Alpha north,Beta south" && window.__ws.runs.size === 1)), `${label}, S1: "Use the saved one" puts the saved one on the page, with its analysis`);
        await b.waitForTimeout(1200);
        check((await names(b)) === "Alpha north,Beta south" && (await firstX(b, "Alpha north")) === square(1).geometry.coordinates[0][0][0], `${label}, S1: and it's still the one saved`);
      }
      check(await until(async () => !(await b.$(".kept-note"))), `${label}, S1: the question goes once it's answered`);
      await ctx.close();
    }

    // Deleted in one tab, changed in the other.
    ctx = await device(viewport);
    a = await seedBrowser(ctx); b = await open(ctx);
    await resume(b, 2);
    await a.evaluate(() => window.__ws.host.removePlace("Alpha", { by: "analyst", reason: "you asked", undo: true }));
    await until(async () => (await names(a)) === "Beta");
    await rename(b, "Beta", "Beta south"); await until(async () => /south/.test(await names(b)));
    check((await names(b)) === "Beta south" && !(await b.$(".kept-note")), `${label}, S1: a site deleted in one tab stays deleted when the other saves something else`);
    await rename(b, "Alpha", "Alpha again");
    check(await until(async () => /Alpha again was deleted in another tab/.test(await said(b))) && await until(() => cardInView(b, ".kept-note"), 4000), `${label}, S1: a change to it there is said not to be kept, in view`);
    await b.screenshot({ path: `/tmp/state-${label}-deleted.png` });
    check((await names(b)) === "Beta south", `${label}, S1: and it doesn't come back (${await names(b)})`);
    // Undo, long after the removal was saved: the site and its analysis are stored again.
    await a.evaluate(() => document.querySelector('.shape.gone [data-op="undo"]').click());
    check(await until(async () => (await names(a)) === "Alpha,Beta south") && /"R1"/.test(await raw(a)), `${label}, S1: Undo after the removal was saved keeps the site again, with its analysis (${await names(a)})`);
    await ctx.close();
  }

  if (run("S2")) {
    const ways = { reload: (p) => p.reload(), "another page": async (p) => { await p.goto(`${BASE}/help/`); await p.goto(`${BASE}/`); }, close: async (p, c) => { await p.close({ runBeforeUnload: true }); return open(c); } };
    const noNotes = (p) => p.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("tobler.leaving.")));
    for (const [way, leave] of Object.entries(ways)) for (const [wait, big] of [[0, false], [300, false], [0, true]]) {
      if (label === "phone" && (way === "another page" || big)) continue;
      const ctx = await device(viewport);
      const a = await seedBrowser(ctx, { big });
      await a.waitForTimeout(1500); // the save after opening is done, so only the rename is waiting
      await rename(a, "Alpha", "Alpha quick");
      if (wait) await a.waitForTimeout(wait);
      await leave(a, ctx);
      const p = ctx.pages().at(-1);
      await ready(p);
      known("S2", (await names(p)) === "Alpha quick,Beta" && await noNotes(p), `${label}, S2: a rename ${wait} ms before leaving (${way}${big ? ", a big project" : ""}) is kept (${await names(p)})`);
      await ctx.close();
    }
    if (label === "desktop") {
      // A removal, and an Undo, just before leaving.
      const ctx = await device(viewport);
      const a = await seedBrowser(ctx);
      await a.waitForTimeout(1500);
      await a.evaluate(() => window.__ws.host.removePlace("Alpha", { by: "analyst", reason: "you asked", undo: true }));
      await a.reload(); await ready(a);
      check((await names(a)) === "Beta", `${label}, S2: a site removed just before leaving stays gone (${await names(a)})`);
      await ctx.close();
      // A new site, made and left at once.
      const ctx2 = await device(viewport);
      const c = await seedBrowser(ctx2);
      await c.waitForTimeout(1500);
      await addSite(c, uuid(50), 9, "Gamma");
      await c.reload(); await ready(c);
      check((await names(c)) === "Alpha,Beta,Gamma", `${label}, S2: a site made just before leaving is kept (${await names(c)})`);
      // Tobler renames a site while the tab is out of sight, and the tab is closed without being looked at again.
      const ctx3 = await device(viewport);
      const e = await seedBrowser(ctx3);
      await e.waitForTimeout(1500);
      await hide(e, true); await e.evaluate(() => { window.requestAnimationFrame = () => 0; });
      await renameBehind(e, "Alpha", "Alpha unseen");
      check(await until(async () => (await names(e)) === "Alpha unseen,Beta", 3000), `${label}, S2: a rename made while the tab is out of sight is saved (${await names(e)})`);
      await renameBehind(e, "Beta", "Beta unseen"); await e.close({ runBeforeUnload: true });
      const e2 = await open(ctx3);
      check((await names(e2)) === "Alpha unseen,Beta unseen", `${label}, S2: and one made as it's closed (${await names(e2)})`);
      await ctx3.close();
      // Changed here just before leaving, and in another tab since: asked on the next load, then settled.
      await resume(c, 2);
      const d = await open(ctx2); await resume(d, 2);
      await rename(c, "Beta", "Beta mine");
      await c.evaluate(() => { window.dispatchEvent(new Event("pagehide")); });
      const kept = await c.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("tobler.leaving.")));
      await c.evaluate(() => { location.href = "/help/"; }); await c.waitForURL(/help/);
      await d.evaluate(async (list) => { const S = await import("/js/projectstore.js"); const [p] = await S.allProjects(); await S.saveProject({ ...p, places: p.places.map((x) => (/^Beta/.test(x.name) ? { ...x, name: "Beta theirs" } : x)) }); for (const [k, v] of list) localStorage.setItem(k, v); }, kept);
      await d.reload(); await ready(d);
      check(kept.length === 1 && await until(async () => !!(await d.$('[data-op="left-mine"]'))) && await until(() => cardInView(d, ".kept-note"), 4000), `${label}, S2: left unsaved and changed elsewhere since: the next load asks, in view`);
      await d.screenshot({ path: `/tmp/state-${label}-left.png` });
      check(/Beta theirs/.test(await names(d)), `${label}, S2: until then the saved one stands`);
      await d.click('[data-op="left-mine"]');
      check(await until(async () => /Beta mine/.test(await names(d)) && await noNotes(d)), `${label}, S2: "Save my last change" keeps it, and the note goes (${await names(d)})`);
      await ctx2.close();
    }
    // Signed in: the account.
    for (const [way, leave] of Object.entries(ways)) {
      if (label === "phone" && way !== "reload") continue;
      const dee = account(`dee${label}${way.replace(/\W/g, "")}`), [one, two, big, fresh] = [uuid(++made), uuid(++made), uuid(++made), uuid(++made)];
      for (const [id, i, name] of [[one, 5, "Field"], [two, 6, "Wood"], [big, 7, "Moor"]]) await putPlace({ db, bucket }, dee.subject, id, { version: 0, body: { ...snap(id, i, name), ...(id === big ? { feature: ring(i, 1500) } : {}), runs: [] } });
      await putWorkingSet({ db }, dee.subject, [one, two, big]);
      const ctx = await device(viewport, dee);
      const p = await open(ctx, 3);
      await p.waitForTimeout(2500);
      // Another tab is looked at and this one come back to, with an edit each side: no false "changed somewhere else".
      await hide(p, true); await rename(p, "Field", "Field one"); await hide(p, false); await hide(p, true); await hide(p, false);
      await rename(p, "Field one", "Field two");
      check(await until(() => heldBy(dee).includes("Field two")) && !/changed somewhere else/.test(await said(p)), `${label}, S2, signed in: edits either side of switching tabs are kept, with no false warning (${heldBy(dee)})`);
      await p.waitForTimeout(1500);
      await rename(p, "Field two", "Field last"); await rename(p, "Wood", "Wood last"); await rename(p, "Moor", "Moor last"); await addSite(p, fresh, 9, "New");
      await leave(p, ctx);
      const q = ctx.pages().at(-1);
      await ready(q, 1);
      check(await until(() => heldBy(dee).join() === "Field last,Moor last,New,Wood last", 4000), `${label}, S2, signed in: three renames (one an outline of 1,500 corners) and a new site just before leaving (${way}) are kept (${heldBy(dee)})`);
      await q.waitForTimeout(1500);
      await q.evaluate((id) => { window.__ws.W?.erase?.add(id); window.__ws.host.removePlace("Wood last", { by: "analyst", reason: "you asked" }); }, two);
      await leave(q, ctx);
      await ready(ctx.pages().at(-1), 1);
      check(await until(() => !heldBy(dee).includes("Wood last"), 4000), `${label}, S2, signed in: a site removed just before leaving stays gone (${heldBy(dee)})`);
      check(!/changed somewhere else/.test(await said(ctx.pages().at(-1))) && await noNotes(ctx.pages().at(-1)), `${label}, S2, signed in: nothing of it is left in the browser, and no warning`);
      await ctx.close();
    }
  }

  if (run("S3")) {
    const ana = account(`ana${label}`), id = uuid(++made);
    await putPlace({ db, bucket }, ana.subject, id, { version: 0, body: { ...snap(id, 5, "North"), runs: [] } });
    await putWorkingSet({ db }, ana.subject, [id]);
    const [one, two] = [await device(viewport, ana), await device(viewport, ana)];
    const a = await open(one, 1), b = await open(two, 1);
    await rename(a, "North", "North field");
    check(await until(() => heldBy(ana).join() === "North field"), `${label}, S3: the first device's rename is kept (${heldBy(ana)})`);
    // The analysis is put on the page as a finished run lands there; no screen is run.
    await b.evaluate(async (r) => { const { showRun } = await import("/js/ws/runcard.js"); window.__ws.host.screening.restore(r); showRun(r); window.__ws.changed("runs"); }, runOn(id, "R1", 5, T2));
    check(await until(async () => /North was changed somewhere else/.test(await said(b))), `${label}, S3: the second device is told the site changed elsewhere`);
    known("S3", bodyOf(id).runs.length === 1 && bodyOf(id).name === "North field", `${label}, S3: its analysis is kept all the same, with the newer name (${bodyOf(id).runs.length} kept; ${bodyOf(id).name})`);
    await one.close(); await two.close();
  }

  if (run("S4")) {
    const bea = account(`bea${label}`), carl = `carl${label}@example.com`, id = uuid(++made), wood = uuid(++made), shed = uuid(++made), fresh = uuid(++made);
    let i = 5;
    for (const [pid, name] of [[id, "Bea's field"], [wood, "Bea's wood"], [shed, "Bea's shed"]]) await putPlace({ db, bucket }, bea.subject, pid, { version: 0, body: { ...snap(pid, ++i, name), runs: [] } });
    await putWorkingSet({ db }, bea.subject, [id, wood, shed]);
    const ctx = await device(viewport, bea);
    const page = await open(ctx, 3);
    const gone = (pid) => !!sql.prepare("SELECT deleted_at FROM places WHERE id = ?").get(pid).deleted_at;
    // The wood is removed in words before the switch, so its Undo can be pressed during it.
    await page.evaluate(() => window.__ws.host.removePlace("Bea's wood", { by: "analyst", reason: "you asked", undo: true }));
    check(await until(() => gone(wood)), `${label}, S4: before the switch, a removed site is hidden in her account`);
    // Another tab signs out and in as Carl, through tobler-web's own sign-in and the emailed code.
    const other = await open(ctx, 2);
    const signIn = (email) => other.evaluate(async (to) => {
      const post = (path, b) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b || {}) });
      await post("/auth/signout");
      window.__code = async (code) => { await post("/auth/code", { email: to, code }); return (await (await fetch("/auth/me")).json()); };
      return (await post("/auth/link", { email: to })).status;
    }, email).then(() => other.evaluate((code) => window.__code(code), /\b\d{6}\b/.exec(outbox.filter((m) => m.to === email).at(-1).text)[0]));
    const me = await signIn(carl);
    const carlHas = { subject: `user:${me.id}` };
    check(me.signed_in && me.email === carl, `${label}, S4: the other tab is signed in as Carl (${me.email})`);
    const setBefore = JSON.stringify(sql.prepare("SELECT * FROM working_sets WHERE user_id = ?").all(me.id));
    const from = sent.length;
    await page.evaluate(async ({ id, f }) => { const P = await import("/js/ws/places.js"); P.addShape(id, f.geometry, "polygon"); P.newPlace(id, f, { status: "accepted", origin: { method: "drawn" }, name: "Bea's new site" }); window.__ws.changed("places"); }, { id: fresh, f: square(9) });
    // During the switch: an Undo of the wood, and the shed removed.
    await page.evaluate(() => { document.querySelector('.shape.gone [data-op="undo"]').click(); window.__ws.host.removePlace("Bea's shed", { by: "analyst", reason: "you asked", undo: true }); });
    await until(() => sent.slice(from).some((r) => r.method !== "GET" && r.path !== "/auth/link"));
    await page.waitForTimeout(2500); // and the working set's own save (1.2 s) has had its turn
    check(heldBy(carlHas).length === 0, `${label}, S4: Carl's account holds nothing of Bea's (${heldBy(carlHas).join() || "nothing"})`);
    check(JSON.stringify(sql.prepare("SELECT * FROM working_sets WHERE user_id = ?").all(me.id)) === setBefore, `${label}, S4: nor does his list of open sites`);
    const words = await said(page);
    check(/signed in to (a different|another) account/.test(words) && words.includes(bea.email) && !/No such place/.test(words), `${label}, S4: Bea's page says why nothing is being saved, and which account to sign in to`);
    // In view, not only on the page: it once passed here while scrolled out of sight.
    const inView = () => cardInView(page, ".away-note");
    check(await until(inView, 4000), `${label}, S4: and it's in view`);
    await page.screenshot({ path: `/tmp/state-${label}-away.png` });
    check(await page.evaluate(() => [...window.__ws.places.values()].map((p) => p.name).sort().join()) === "Bea's field,Bea's new site,Bea's wood" && gone(wood) && !gone(shed), `${label}, S4: her work stays on her page, and her account is as it was`);
    check((words.match(/aren't being saved/g) || []).length === 1, `${label}, S4: said once, not at every try`);
    await page.evaluate(() => { document.querySelector("#conversation").scrollTop = 0; });
    const back = await signIn(bea.email);
    check(back.id === bea.uid, `${label}, S4: the other tab signs back in as Bea`);
    await page.evaluate(() => window.dispatchEvent(new Event("focus"))); // she comes back to the first tab
    check(await until(() => heldBy(bea).join() === "Bea's field,Bea's new site,Bea's wood", 10000), `${label}, S4: back in her account, the new site, the Undo and the removal are all kept with no more edits (${heldBy(bea).join()})`);
    check(heldBy(carlHas).length === 0, `${label}, S4: and Carl's is still empty`);
    check(await until(async () => /again\. The changes on this page are saved\./.test(await said(page))), `${label}, S4: the page says they're saved`);
    await signIn(carl);
    await page.waitForTimeout(3200); // the page looks at most every three seconds
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    check(await until(async () => ((await said(page)).match(/aren't being saved/g) || []).length === 1) && await until(inView, 4000), `${label}, S4: a second switch is said, in view, on coming back to the tab, before anything is changed`);
    await page.screenshot({ path: `/tmp/state-${label}-other-account.png` });
    await ctx.close();
  }

  if (run("S5")) {
    const { unzipSync, strFromU8 } = await import("fflate");
    const LINK = "https://www.energyconsents.scot/ApplicationDetails.aspx?cr=ECU00004736";
    const card = (page, name) => page.locator(".shape:not(.gone)", { has: page.locator("h2 .name", { hasText: new RegExp(`^${name}$`) }) });
    const write = async (page, name, text, link) => { const c = card(page, name); await unfold(page, name); await c.locator('[data-op="note"]').click(); await c.locator("textarea").fill(text); await c.locator('input[name="link"]').fill(link); await c.locator('.note-form [type="submit"]').click(); };
    // Cards fold when another comes to the front: open this one as a person would.
    const unfold = async (page, name) => { await page.bringToFront(); const f = card(page, name).locator('[data-op="fold"]'); if ((await f.getAttribute("aria-expanded")) === "false") await f.click(); };
    const shown = (page, name) => card(page, name).locator(".site-note").evaluate((b) => (b.hidden ? null : [b.querySelector("p").textContent, b.querySelector("a").getAttribute("href")]));
    const has = async (page, name) => JSON.stringify(await shown(page, name)) === JSON.stringify(["ECU00004736, doc 0201", LINK]);
    const readmeOf = async (page, press) => { const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 240000 }).catch(async (e) => { throw new Error(`${e.message} ${await page.evaluate(() => window.__st || document.querySelector("#pack-status")?.textContent)}`); }), press()]); const files = unzipSync(new Uint8Array(await readFile(await dl.path()))); const get = (end) => strFromU8(files[Object.keys(files).find((k) => k.endsWith(end))]); return { readme: get("README.txt"), run: JSON.parse(get("run.json")) }; };
    const carries = ({ readme, run: r }) => readme.includes("ECU00004736, doc 0201") && readme.includes(LINK) && r.features.find((f) => f.properties.role === "site").properties.link === LINK;

    let ctx = await device(viewport);
    let a = await seedBrowser(ctx, { grid: false }); // the stored analysis is older than recorded grid units, which a data pack needs
    if (label === "phone") await a.evaluate(async () => { (await import("/js/ws/sheet.js")).expandSheet(); });
    await unfold(a, "Alpha");
    await card(a, "Alpha").locator('[data-op="note"]').scrollIntoViewIfNeeded();
    await a.screenshot({ path: `/tmp/state-${label}-note-none.png` });
    check((await shown(a, "Alpha")) === null && (await card(a, "Alpha").locator('[data-op="note"]').innerText()) === "Add note", `${label}, S5: a site with no note shows only "Add note"`);
    await write(a, "Alpha", "ECU00004736, doc 0201", "javascript:alert(1)");
    check(/web address/.test(await card(a, "Alpha").locator(".note-error").innerText()) && !/ECU00004736/.test(await raw(a)), `${label}, S5: a link that isn't a web address is refused, saying why, and nothing is saved`);
    await card(a, "Alpha").locator(".note-form").scrollIntoViewIfNeeded();
    await a.screenshot({ path: `/tmp/state-${label}-note-form.png` });
    const small = await card(a, "Alpha").locator(".note-form button, .note-form input").evaluateAll((l) => l.filter((b) => b.getBoundingClientRect().height < 44).length);
    if (label === "phone") check(small === 0, `${label}, S5: on a phone everything tapped is at least 44 px (${small} smaller)`);
    await card(a, "Alpha").locator('input[name="link"]').press("Escape");
    check((await shown(a, "Alpha")) === null && await card(a, "Alpha").locator(".note-form").isHidden(), `${label}, S5: Escape leaves it as it was`);
    await write(a, "Alpha", "ECU00004736, doc 0201", LINK.replace("https://", ""));
    check(await has(a, "Alpha"), `${label}, S5: the note and its link show on the card (${JSON.stringify(await shown(a, "Alpha"))})`);
    await card(a, "Alpha").locator(".site-note").scrollIntoViewIfNeeded();
    await a.screenshot({ path: `/tmp/state-${label}-note.png` });
    await a.reload(); await ready(a); await resume(a, 2); // at once: it may not have been saved yet
    check(await has(a, "Alpha") && (await shown(a, "Beta")) === null, `${label}, S5: signed out, it's there after a reload straight away, on that site only`);

    // Download data, from the Data tab and from the report on a page of its own; and a shared link's.
    const viaTab = await a.evaluate(async () => { const { downloadData } = await import("/js/ws/datatab.js"); window.__dl = () => downloadData([...window.__ws.runs.values()][0].record, (t) => { window.__st = t; }).catch((e) => { window.__st = `failed: ${e.stack}`; }); return true; }) && await readmeOf(a, () => a.evaluate(() => { window.__dl(); }));
    check(carries(viaTab), `${label}, S5: Download data in the workspace has the note and the link`);
    const code = await a.evaluate(async () => { const e = [...window.__ws.runs.values()][0]; return (e.shareReady || await e.share).code; });
    if (label === "desktop") for (const [what, url, want] of [["the report on a page of its own", `${BASE}/report.html?place=${uuid(1)}#${code}`, true], ["a shared link", `${BASE}/report.html#${code}`, false]]) {
      const r = await ctx.newPage(); r.on("pageerror", (e) => errors.push(e.message));
      await r.goto(url); await r.waitForSelector("#data", { timeout: 60000 }); await r.click("#data"); await r.waitForSelector("#pack[open]");
      const got = await readmeOf(r, () => r.click("#pack-go"));
      check(want ? carries(got) : !/ECU00004736/.test(JSON.stringify(got)), `${label}, S5: Download data from ${what} ${want ? "has it too" : "doesn't have it"}`);
      await r.close();
    }
    // A second tab: a note written there is kept, and the same site's note changed in both is asked about.
    const b = await open(ctx); await resume(b, 2);
    if (label === "phone") await b.evaluate(async () => { (await import("/js/ws/sheet.js")).expandSheet(); });
    await write(a, "Alpha", "From A", ""); await until(async () => /From A/.test(await raw(a)));
    await write(b, "Alpha", "From B", "");
    check(await until(async () => /with a different note/.test(await said(b))) && /From A/.test(await raw(b)), `${label}, S5: a note changed in two tabs is asked about, and the first stands`);
    await b.click('.kept-note [data-op="clash-here"]');
    check(await until(async () => /From B/.test(await raw(b)) && !/From A/.test(await raw(b))), `${label}, S5: "Save this page's" saves this page's note`);
    await write(b, "Alpha", "", "");
    check(await until(async () => !/From B/.test(await raw(b))) && (await shown(b, "Alpha")) === null, `${label}, S5: emptying both boxes takes the note off`);
    await ctx.close();

    const eve = account(`eve${label}`), id = uuid(++made);
    await putPlace({ db, bucket }, eve.subject, id, { version: 0, body: { ...snap(id, 5, "North"), runs: [] } });
    await putWorkingSet({ db }, eve.subject, [id]);
    ctx = await device(viewport, eve);
    a = await open(ctx, 1);
    if (label === "phone") await a.evaluate(async () => { (await import("/js/ws/sheet.js")).expandSheet(); });
    await write(a, "North", "ECU00004736, doc 0201", LINK);
    check(await until(() => bodyOf(id).note?.link === LINK), `${label}, S5: signed in, the account keeps it`);
    await a.reload(); await ready(a, 1);
    check(await has(a, "North"), `${label}, S5: signed in, it's there after a reload`);
    await ctx.close();
  }
}
check(!errors.length, `no page errors (${errors.slice(0, 3).join(" | ") || "none"})`);
await browser.close();
server.close();
const n = (w) => results.filter((r) => r.startsWith(w)).length;
console.log(`\n${n("PASS")} passed, ${n("FAIL")} failed, ${n("KNOWN")} known`);
process.exit(n("FAIL") ? 1 : 0);
