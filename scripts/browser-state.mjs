// Kept work (25 Dec; design: the claude.ai project's claude/state-tests-design-2026-12-25.md): is a change lost, or put in
// the wrong account, when two workspaces are open at once, a page is left mid-save, or the account changes under one?
// The other browser checks drive one page at a time. Each step reads what's stored, not only what the page shows.
//   S1. Signed out, two tabs: a save from the older tab leaves the newer tab's change alone.
//   S2. Signed out, a change made just before leaving the page is there on coming back.
//   S3. One account on two devices: an analysis made on a page whose site has since changed elsewhere is still kept.
//   S4. Another tab signs out and in as someone else: nothing from the page left open goes into that account, the page
//       says so, and signing back in saves it.
// KNOWN holds the steps that fail today because of a fault that's listed and not fixed yet. They print as KNOWN and don't
// fail the check; one that starts passing does, so the list can only shrink with the fix. (Test runners call this xfail.)
// The page is served as https://beta.asktobler.com from the repo; /auth, /places, /projects and /working-set answered by
// tobler-web's own code on node:sqlite, R2 as a Map, the mailer faked. No model, no publisher, no cost.
// Run: node --import ./scripts/route-local.mjs scripts/browser-state.mjs [chrome path] [S1 S2 …]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { headersFor } from "./web-headers.mjs";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handlePlaces, putPlace } from "../web/accounts/places.mjs";
import { handleProjects, putWorkingSet } from "../web/accounts/projects.mjs";

const KNOWN = { S1: "F159", S2: "F160", S3: "F161" };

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
async function files(route) {
  const r = route.request(), u = new URL(r.url());
  const own = u.pathname.startsWith("/auth/") ? (q) => handleAuth(q, { db, mailer, limiter: null, now: Date.now() })
    : /^\/places(\/|$)/.test(u.pathname) ? (q) => handlePlaces(q, { db, bucket })
    : /^\/(projects(\/|$)|working-set$)/.test(u.pathname) ? (q) => handleProjects(q, { db, bucket }) : null;
  if (own) {
    const res = await own(new Request(r.url(), { method: r.method(), headers: new Headers(await r.allHeaders()), body: ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer() }));
    sent.push({ method: r.method(), path: u.pathname, status: res.status });
    return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
  }
  if (u.pathname === "/logs") return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  try { await route.fulfill({ status: 200, body: await readFile(ROOT + p), contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) }); }
  catch { await route.fulfill({ status: 404, body: "not found" }); }
}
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

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const errors = [];
async function device(viewport, who = null) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route(/openfreemap|nominatim|wikidata|overpass|tobler-api|noaa|emodnet|versatiles/, (r) => r.abort());
  await ctx.route(`${BASE}/**`, files);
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
const rename = (page, from, to) => page.evaluate(([a, b]) => { window.__ws.host.renamePlace(a, b); }, [from, to]);
const stored = (page) => page.evaluate(async () => (await (await import("/js/projectstore.js")).allProjects()).flatMap((p) => p.places.map((x) => ({ name: x.name, first: x.feature.geometry.coordinates[0][0] }))));
const names = async (page) => (await stored(page)).map((p) => p.name).sort().join();
const said = (page) => page.evaluate(() => document.querySelector("#conversation").innerText);
/** Wait until fn() is true, up to `ms`; → whether it was. A step waits for what it's about, not for a set time. */
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await new Promise((ok) => setTimeout(ok, 150)); } return !!(await fn()); };
const seedBrowser = async (ctx) => {
  const page = await open(ctx);
  await page.evaluate(async (pr) => { await (await import("/js/projectstore.js")).saveProject(pr); localStorage.setItem("tobler.project", pr.id); localStorage.setItem("tobler.working-set", JSON.stringify(pr.places.map((x) => x.id))); },
    { id: "p1", name: "Linlithgow", named: true, created_at: T1, updated_at: T1, counts: { Area: 2 }, places: [snap(uuid(1), 1, "Alpha"), snap(uuid(2), 2, "Beta")], runs: [runOn(uuid(1), "R1", 1, T1)] });
  await page.reload();
  await ready(page);
  await resume(page, 2);
  return page;
};

let made = 100; // place ids are global: each step makes its own
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const run = (step) => (!ONLY.length || ONLY.includes(step)) && (label === "desktop" || step === "S2" || step === "S4");

  if (run("S1")) {
    const ctx = await device(viewport);
    const a = await seedBrowser(ctx);
    const b = await open(ctx);
    await resume(b, 2);
    await rename(a, "Alpha", "Alpha north");
    check(await until(async () => (await names(a)) === "Alpha north,Beta"), `${label}, S1: the newer tab's rename is kept (${await names(a)})`);
    await rename(b, "Beta", "Beta south");
    await until(async () => /Beta south/.test(await names(b)));
    known("S1", (await names(b)) === "Alpha north,Beta south", `${label}, S1: a rename in the older tab keeps both changes (${await names(b)})`);
    await ctx.close();
  }

  if (run("S2")) {
    for (const wait of [0, 300]) {
      const ctx = await device(viewport);
      const a = await seedBrowser(ctx);
      await a.waitForTimeout(1500); // the save after opening is done, so only the rename is waiting
      await rename(a, "Alpha", "Alpha quick");
      if (wait) await a.waitForTimeout(wait);
      await a.reload();
      await ready(a);
      known("S2", (await names(a)) === "Alpha quick,Beta", `${label}, S2: a rename ${wait} ms before leaving the page is kept (${await names(a)})`);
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
    const inView = () => page.evaluate(() => { const c = document.querySelector(".away-note"), box = document.querySelector("#conversation"); if (!c) return false; const r = c.getBoundingClientRect(), b = box.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.height > 0 && r.top >= b.top - 1 && r.bottom <= Math.min(b.bottom, innerHeight) + 1 && c.contains(at); });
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
}
check(!errors.length, `no page errors (${errors.slice(0, 3).join(" | ") || "none"})`);
await browser.close();
const n = (w) => results.filter((r) => r.startsWith(w)).length;
console.log(`\n${n("PASS")} passed, ${n("FAIL")} failed, ${n("KNOWN")} known`);
process.exit(n("FAIL") ? 1 : 0);
