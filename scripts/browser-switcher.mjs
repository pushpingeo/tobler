// The working set and the site switcher (19 Dec, steps 2 and 3; design: the claude.ai project's
// claude/working-set-design-2026-12-19.md, Rob's decisions). Desktop and phone, signed out and signed in:
//   - a fresh load opens only the working set, never a whole project or the whole account;
//   - the switcher names the site in focus and how many are open, lists the open sites (with Put away), New site, and the
//     sites kept but not open (with Open);
//   - Open brings a kept site in with its screens, with no reload, even one from another project holding its own R1;
//   - Put away saves first and takes the site off the page; nothing is deleted from its project or the account;
//   - above three open sites the page asks, and never puts one away by itself;
//   - signed out, each site is saved back to its own browser project; signed in, the account keeps the set.
// The page is served as https://beta.asktobler.com from the repo; /auth, /places and /working-set answered by tobler-web's
// own code on node:sqlite, R2 as a Map.
// Run: node --import ./scripts/route-local.mjs scripts/browser-switcher.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { headersFor } from "./web-headers.mjs";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handlePlaces, putPlace, putRun } from "../web/accounts/places.mjs";
import { handleProjects, putWorkingSet, getWorkingSet, makeProject } from "../web/accounts/projects.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const BASE = "https://beta.asktobler.com";
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown", ".geojson": "application/json", ".txt": "text/plain" };

// tobler-web's accounts on node:sqlite.
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(`${ROOT}/web/accounts/schema.sql`, "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? {} : null), put: async (k, v) => { objects.set(k, String(v)); }, delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
};
let signedIn = false;
const sent = [];
const asRequest = async (route) => {
  const r = route.request();
  const headers = new Headers(await r.allHeaders());
  return new Request(r.url(), { method: r.method(), headers, body: ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer() });
};
const reply = async (route, res) => route.fulfill({ status: res.status, headers: { "content-type": "application/json" }, body: Buffer.from(await res.arrayBuffer()) });
async function files(route) {
  const u = new URL(route.request().url());
  if (u.pathname.startsWith("/auth/")) {
    if (!signedIn) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(u.pathname === "/auth/me" ? { available: true, signed_in: false } : { error: "no" }) });
    return reply(route, await handleAuth(await asRequest(route), { db, mailer: null, limiter: null, now: Date.now() }));
  }
  if (u.pathname === "/places" || u.pathname.startsWith("/places/")) { sent.push({ method: route.request().method(), url: u.pathname + u.search }); return reply(route, await handlePlaces(await asRequest(route), { db, bucket })); }
  if (u.pathname === "/working-set" || u.pathname.startsWith("/projects")) { sent.push({ method: route.request().method(), url: u.pathname }); return reply(route, await handleProjects(await asRequest(route), { db, bucket })); }
  if (u.pathname === "/logs") return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  try {
    const body = await readFile(ROOT + p);
    await route.fulfill({ status: 200, body, contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) });
  } catch { await route.fulfill({ status: 404, body: "not found" }); }
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const square = (i) => { const x = r6(-3.6 + i * 0.03), y = 55.97; return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [r6(x + 0.01), y], [r6(x + 0.01), r6(y + 0.01)], [x, r6(y + 0.01)], [x, y]]] } }; };
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const snap = (id, i, name) => ({ id, name, alias: `Area ${i}`, kind: "Area", feature: square(i), status: "accepted", origin: { method: "drawn" }, edits: [] });
const REC = (({ record, ...r }) => record || r)(JSON.parse(readFileSync(new URL("../test/fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8")));
const runOn = (placeId, id, i, at) => { const r = structuredClone(REC); Object.assign(r.tobler_run, { id, place_id: placeId, started_at: at, finished_at: at }); for (const f of r.features) if (f.properties.role === "site") f.geometry = square(i).geometry; return r; };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  signedIn = false;
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ctx.route(/openfreemap|nominatim|wikidata|overpass|tobler-api|noaa|emodnet|versatiles/, (r) => r.abort());
  await ctx.route(`${BASE}/**`, files);
  const panel = () => (label === "phone" ? page.evaluate(() => { const p = document.getElementById("panel"); p.classList.remove("collapsed"); p.classList.add("tall"); }) : null);
  const ready = async (n = 0) => { await page.waitForFunction((k) => window.__ws?.draw && window.__ws.places.size >= k, n, { timeout: 40000 }); await page.waitForTimeout(800); await panel(); };
  const openSwitcher = () => page.evaluate(() => { const d = document.querySelector("#sitetree .switcher"); if (d && !d.classList.contains("open")) d.querySelector(".sw-trigger").click(); });
  const head = () => page.evaluate(() => ({ project: document.querySelector("#sitetree .sw-project")?.firstChild?.textContent || "", sub: document.querySelector("#sitetree .sw-sub")?.textContent || "" }));
  // Rob's five decisions (20 Dec): it floats over the chat, Esc and a click outside close it with focus back on the button,
  // one row leads to the library, the header names the project, the shown site has a neutral mark, newest screen only.
  const floatChecks = async (who) => {
    await openSwitcher();
    const g = await page.evaluate(() => {
      const box = document.querySelector("#sitetree .switcher"), pop = box.querySelector(".sw-pop"), trig = box.querySelector(".sw-trigger");
      const conv = document.getElementById("conversation").getBoundingClientRect(), r = pop.getBoundingClientRect(), cs = getComputedStyle(pop);
      const cur = box.querySelector(".site-row.current");
      return { expanded: trig.getAttribute("aria-expanded"), popup: trig.getAttribute("aria-haspopup"), position: cs.position, shadow: cs.boxShadow !== "none" || innerWidth <= 720,
        overChat: r.bottom > conv.top + 20, slotH: document.getElementById("sitetree").getBoundingClientRect().height,
        libs: box.querySelectorAll("[data-op='open-library']").length, libText: box.querySelector("[data-op='open-library']")?.textContent || "",
        kept: /Kept/.test(box.textContent), nested: box.querySelectorAll("details").length, curBg: cur ? getComputedStyle(cur).backgroundColor : "", tick: !!cur?.querySelector(".ic-check"),
        runsPerSite: [...box.querySelectorAll(".site-node")].map((n) => n.querySelectorAll(".run-row").length), focusIn: pop.contains(document.activeElement),
        scrim: !box.querySelector(".sw-scrim").hidden };
    });
    check(g.expanded === "true" && g.popup === "dialog" && g.position === "absolute" && g.shadow && g.overChat && g.slotH < 70 && g.focusIn,
      `${who}: the switcher opens as a panel over the chat, not in the flow (slot ${Math.round(g.slotH)}px, focus inside, ${g.position})`);
    check(g.libs === 1 && /^All sites and projects \(\d+\)$/.test(g.libText.trim()) && !g.kept && !g.nested,
      `${who}: one row to the library ("${g.libText.trim()}"), no "Kept", no nested disclosure`);
    check(g.tick && !/251, 233, 231/.test(g.curBg) && g.runsPerSite.every((n) => n <= 1), `${who}: the shown site has a tick and a neutral wash (${g.curBg}); one screen line a site at most (${g.runsPerSite.join()})`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const esc = await page.evaluate(() => ({ open: document.querySelector("#sitetree .switcher").classList.contains("open"), focus: document.activeElement?.classList.contains("sw-trigger") }));
    check(!esc.open && esc.focus, `${who}: Esc closes it and focus goes back to the button`);
    await openSwitcher();
    // A click outside: on the scrim over the chat (desktop) or on the map (phone, where the panel fills the sheet).
    if (innerW() > 720) await page.mouse.click(200, 780); else await page.evaluate(() => document.querySelector("#map canvas, #map").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await page.waitForTimeout(150);
    const out = await page.evaluate(() => ({ open: document.querySelector("#sitetree .switcher").classList.contains("open"), focus: document.activeElement?.classList.contains("sw-trigger") }));
    check(!out.open && (out.focus || innerW() <= 720), `${who}: a click outside closes it${innerW() > 720 ? ", focus back on the button" : ""}`);
  };
  const innerW = () => viewport.width;
  const state = () => page.evaluate(() => ({
    open: [...window.__ws.places.values()].map((p) => p.name).sort(),
    cards: [...document.querySelectorAll(".run")].map((c) => c.dataset.run),
    current: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ")[0],
    count: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ").at(-1),
    kept: [...document.querySelectorAll("#sitetree .recent .open-site .name")].map((e) => e.textContent),
    putAway: document.querySelectorAll("#sitetree .put-away").length,
    ids: JSON.parse(localStorage.getItem("tobler.working-set") || "null"),
  }));
  const projects = () => page.evaluate(async () => (await import("/js/projectstore.js")).allProjects().then((l) => Object.fromEntries(l.map((p) => [p.id, { places: p.places.map((x) => x.name).sort(), runs: p.runs.map((r) => `${r.tobler_run.place_id.slice(-2)}:${r.tobler_run.id}`).sort() }]))));

  // ---- signed out -------------------------------------------------------------------------------------------------
  // Two browser projects: P1 holds Alpha (with R1) and Beta; P2 holds Gamma (with its own R1). The working set is Alpha.
  await page.goto(BASE + "/");
  await ready();
  const A = uuid(1), B = uuid(2), C = uuid(3);
  const T1 = "2026-12-18T10:00:00.000Z", T2 = "2026-12-18T11:00:00.000Z";
  await page.evaluate(async ({ list }) => { const S = await import("/js/projectstore.js"); for (const p of list) await S.saveProject(p); localStorage.setItem("tobler.project", "p1"); localStorage.setItem("tobler.working-set", JSON.stringify(list[0].places.slice(0, 1).map((x) => x.id))); },
    { list: [{ id: "p1", name: "Linlithgow", named: true, created_at: T1, updated_at: T1, counts: { Area: 2 }, places: [snap(A, 1, "Alpha"), snap(B, 2, "Beta")], runs: [runOn(A, "R1", 1, T1)] },
      { id: "p2", name: "Gamma", created_at: T2, updated_at: T2, counts: { Area: 1 }, places: [snap(C, 3, "Gamma")], runs: [runOn(C, "R1", 3, T2)] }] });
  await page.reload();
  await ready();
  await page.waitForSelector(".resume [data-op='resume']", { timeout: 20000 });
  check(/Pick up where you left off\? Alpha: 1 site, 1 screen/.test(await page.locator(".resume p").textContent()), `${label}, signed out: the resume card offers the working set, not the whole project (${await page.locator(".resume p").textContent()})`);
  await page.click(".resume [data-op='resume']");
  await ready(1);
  let s = await state();
  check(s.open.join() === "Alpha" && s.cards.join() === "R1" && s.current === "Alpha" && s.count === "1 open", `${label}, signed out: only the working set opens (${s.open.join()}; "${s.current}", ${s.count})`);
  let h = await head();
  check(h.project === "Linlithgow" && h.sub === "Alpha · 1 open", `${label}, signed out: the header names the project, then the site and how many are open ("${h.project}" / "${h.sub}")`);
  check(await page.evaluate(() => { const t = document.querySelector("#sitetree .sw-trigger"), c = t.querySelector(".chev").getBoundingClientRect(), r = document.getElementById("sitetree").getBoundingClientRect(); return t.getBoundingClientRect().width > r.width - 2 && r.right - c.right < 30; }), `${label}: the chevron sits at the right-hand end of the button`);
  await floatChecks(`${label}, signed out`);
  await openSwitcher();
  s = await state();
  check(s.kept.join() === "Gamma,Beta" && s.putAway === 1, `${label}, signed out: Recent lists the kept sites, newest project first, each one row that opens it (${s.kept.join(", ")})`);
  await page.screenshot({ path: `/tmp/switcher-${label}-out-open.png` });

  // Open Gamma from P2: on the page with its own R1, beside Alpha's, with no reload.
  const navs = []; page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
  await page.locator(`#sitetree .open-site[data-site="${C}"]`).click();
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  s = await state();
  h = await head();
  check(h.project === "Not in a project" && /\+1 project/.test(await page.locator("#sitetree .sw-extra").textContent().catch(() => "")) && h.sub === "Gamma · 2 open",
    `${label}, signed out: with Gamma (an unnamed browser project) in focus beside Alpha, "Not in a project +1 project" ("${h.project}" / "${h.sub}")`);
  check(s.open.join() === "Alpha,Gamma" && s.cards.filter((x) => x === "R1").length === 2 && !navs.length && s.ids?.[0] === C,
    `${label}, signed out: Open brings Gamma in with its own R1 beside Alpha's, no reload, first in the set (${s.cards.join()}; ${JSON.stringify(s.ids?.map((x) => x.slice(-1)))})`);
  check(await page.evaluate(() => [...window.__ws.runs.keys()].length) === 2, `${label}, signed out: two screens called R1 on the page, kept apart (two run keys)`);
  // A new site joins the active project (P1) and the set; P2 isn't written with it.
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Delta", origin: { method: "drawn" }, status: "accepted" }), square(4));
  await page.waitForTimeout(1600);
  let pr = await projects();
  check(pr.p1.places.join() === "Alpha,Beta,Delta" && pr.p2.places.join() === "Gamma" && pr.p1.runs.length === 1 && pr.p2.runs.length === 1,
    `${label}, signed out: each site is saved to its own project; the new one joins the active project (${JSON.stringify(pr)})`);

  // Put away Alpha: off the page; P1 still holds it and its screen.
  await panel();
  await openSwitcher();
  await page.locator(`#sitetree .put-away[data-site="${A}"]`).click();
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.waitForTimeout(1600);
  s = await state();
  pr = await projects();
  check(s.open.join() === "Delta,Gamma" && !s.ids.includes(A) && s.cards.join() === "R1" && pr.p1.places.includes("Alpha") && pr.p1.runs.length === 1,
    `${label}, signed out: Put away takes Alpha and its screen off the page; its project still holds both (${s.open.join()}; ${JSON.stringify(pr.p1)})`);
  check(await page.evaluate(() => /Put away Alpha\. It's kept in this browser/.test(document.querySelector("#conversation").textContent)), `${label}, signed out: a short note says it's kept and how to open it`);
  check(await page.evaluate(() => window.__ws.host.screening.runs?.size ?? [...window.__ws.runs.keys()].length) === 1, `${label}, signed out: the session holds only the open site's screen`);

  // Above three: the page asks, and puts nothing away by itself.
  await page.evaluate((fs) => { for (const [i, f] of fs.entries()) window.__ws.host.addPlace({ feature: f, name: ["Epsilon", "Zeta"][i], origin: { method: "drawn" }, status: "accepted" }); }, [square(5), square(6)]);
  await page.waitForTimeout(1200);
  s = await state();
  const nudge = await page.locator(".ws-nudge").last().textContent().catch(() => "");
  check(s.open.length === 4 && /4 sites are open\. Put away (Gamma|Delta)/.test(nudge), `${label}, signed out: with four open, the page asks about the oldest (${nudge.slice(0, 70)})`);
  await page.locator(".ws-nudge [data-op='nudge-keep']").last().click();
  await page.waitForTimeout(400);
  check((await state()).open.length === 4 && !(await page.locator(".ws-nudge").count()), `${label}, signed out: "Keep them all open" keeps all four (no hard cap)`);
  await page.screenshot({ path: `/tmp/switcher-${label}-out-four.png` });

  // Delete Zeta: it leaves its project; Alpha (put away) and Beta (never opened) stay.
  // The bin asks first (Rob's card, 20 Dec): yes.
  page.once("dialog", (d) => d.accept());
  await page.evaluate(() => { const p = [...window.__ws.places.values()].find((x) => x.name === "Zeta"); p.card.querySelector('[data-op="delete"]').click(); });
  await page.waitForTimeout(1600);
  pr = await projects();
  check(pr.p1.places.join() === "Alpha,Beta,Delta,Epsilon", `${label}, signed out: a deleted site leaves its project; sites put away or never opened stay (${pr.p1.places.join()})`);

  // Reload: the same set comes back, not the whole of either project.
  await page.reload();
  await ready();
  await page.waitForSelector(".resume [data-op='resume']", { timeout: 20000 });
  await page.click(".resume [data-op='resume']");
  await ready(3);
  s = await state();
  check(s.open.join() === "Delta,Epsilon,Gamma" && s.cards.join() === "R1", `${label}, signed out: a reload opens the same sites (${s.open.join()}; ${s.cards.join()})`);
  await openSwitcher();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `/tmp/switcher-${label}-out-reload.png` });
  await page.locator("#sitetree").screenshot({ path: `/tmp/switcher-${label}-out-menu.png` }).catch(() => {});

  // ---- signed in ------------------------------------------------------------------------------------------------
  // An account with four places; the working set is North and East; West has two screens.
  const uid = `u_switch${label}000000000000`.slice(0, 24);
  const token = createHash("sha256").update(label).digest("base64url").slice(0, 43);
  const now = new Date().toISOString();
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(uid, `${label}@example.com`, now);
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(createHash("sha256").update(token).digest("hex"), uid, now, new Date(Date.now() + 864e5).toISOString());
  const subj = `user:${uid}`;
  const o = label === "phone" ? 100 : 0; // ids are global: each account its own
  const ids = { North: uuid(11 + o), East: uuid(12 + o), West: uuid(13 + o), South: uuid(14 + o) };
  let i = 10;
  const proj = await makeProject({ db }, subj, { name: "Garvary" });
  for (const [name, id] of Object.entries(ids)) await putPlace({ db, bucket }, subj, id, { version: 0, body: { ...snap(id, ++i, name), runs: [], ...(name === "North" || name === "East" ? { tags: [proj.id] } : {}) } });
  const w1 = await putRun({ db, bucket }, subj, ids.West, JSON.stringify(runOn(ids.West, "R1", 13, T1)));
  const w2 = await putRun({ db, bucket }, subj, ids.West, JSON.stringify(runOn(ids.West, "R2", 13, T2)));
  await putPlace({ db, bucket }, subj, ids.West, { version: 1, body: { ...snap(ids.West, 13, "West"), runs: [w1.hash, w2.hash] } });
  await putWorkingSet({ db }, subj, [ids.North, ids.East]);
  signedIn = true;
  await ctx.addCookies([{ name: COOKIE, value: token, url: BASE, httpOnly: true, secure: true, sameSite: "Lax" }]);
  sent.length = 0;
  await page.reload();
  await ready(2);
  await page.waitForTimeout(800);
  s = await state();
  check(s.open.join() === "East,North" && sent.filter((r) => r.url.startsWith("/places?open=1")).length === 1, `${label}, signed in: only the account's working set opens (${s.open.join()}; ${sent.map((r) => r.url.slice(0, 40)).join(", ")})`);
  await openSwitcher();
  s = await state();
  check(s.kept.includes("West") && s.kept.includes("South") && !s.kept.includes("North") && s.count === "2 open", `${label}, signed in: Recent lists West and South, not open (${s.kept.join(", ")}; ${s.count})`);
  h = await head();
  check(h.project === "Garvary" && / · 2 open$/.test(h.sub), `${label}, signed in: the header names the account project the focused site is in ("${h.project}" / "${h.sub}")`);
  await floatChecks(`${label}, signed in`);
  await openSwitcher();
  await page.screenshot({ path: `/tmp/switcher-${label}-in-open.png` });
  await page.locator("#sitetree").screenshot({ path: `/tmp/switcher-${label}-in-menu.png` }).catch(() => {});
  // Open West: its newest screen with a card, the earlier one held (slim); no reload.
  await page.locator(`#sitetree .open-site[data-site="${ids.West}"]`).click();
  await page.waitForFunction(() => window.__ws.places.size === 3, null, { timeout: 15000 });
  await page.waitForTimeout(1600);
  s = await state();
  const held = await page.evaluate(() => [...window.__ws.runs.values()].map((e) => `${e.record.tobler_run.id}:${e.card ? "card" : "held"}`).sort());
  check(s.open.includes("West") && held.join() === "R1:held,R2:card", `${label}, signed in: Open brings West in, its newest screen with a card and the earlier held (${held.join()})`);
  await page.waitForTimeout(1500);
  check(JSON.stringify((await getWorkingSet(db, subj)).places) === JSON.stringify([ids.West, ids.North, ids.East]) || (await getWorkingSet(db, subj)).places[0] === ids.West,
    `${label}, signed in: the account keeps the new working set, West first`);
  // Put away North: no DELETE reaches the account, North is still there, the set no longer names it.
  sent.length = 0;
  await panel();
  await openSwitcher();
  await page.locator(`#sitetree .put-away[data-site="${ids.North}"]`).click();
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  const kept = sql.prepare("SELECT id FROM places WHERE deleted_at IS NULL").all().map((r) => r.id);
  check(!sent.some((r) => r.method === "DELETE") && kept.includes(ids.North) && !(await getWorkingSet(db, subj)).places.includes(ids.North),
    `${label}, signed in: Put away sends no DELETE; the account keeps North; the working set drops it (${sent.map((r) => `${r.method} ${r.url.slice(0, 30)}`).join(", ") || "no requests"})`);
  // A later save (an edit to East) still deletes nothing.
  sent.length = 0;
  await page.evaluate(() => { const p = [...window.__ws.places.values()].find((x) => x.name === "East"); window.__ws.host.updatePlace("East", { ...p.feature, geometry: { ...p.feature.geometry, coordinates: [p.feature.geometry.coordinates[0].map(([x, y]) => [x + 0.001, y])] } }, "moved a little"); });
  await page.waitForTimeout(2500);
  check(!sent.some((r) => r.method === "DELETE") && sent.some((r) => r.method === "PUT" && r.url.includes(ids.East)), `${label}, signed in: a later save of East deletes nothing (${sent.map((r) => r.method).join(", ")})`);
  // Reload: the account's set opens again (West, East).
  await page.reload();
  await ready(2);
  s = await state();
  check(s.open.join() === "East,West", `${label}, signed in: a reload opens the kept set (${s.open.join()})`);
  await page.screenshot({ path: `/tmp/switcher-${label}-in-reload.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${results.filter((r) => r.startsWith("PASS")).length} of ${results.length} passed`);
if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
