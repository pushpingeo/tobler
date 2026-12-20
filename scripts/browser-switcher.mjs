// The working set and the site header (19 Dec, steps 2 and 3; design: the claude.ai project's
// claude/working-set-design-2026-12-19.md, Rob's decisions; since 20 Dec ~11:50 the header opens All sites and projects,
// whose "On the map" view replaced the floating list). Desktop and phone, signed out and signed in:
//   - a fresh load opens only the working set, never a whole project or the whole account;
//   - the header names the project of the site in focus, the site and how many are open, and opens All sites and
//     projects on that project; On the map lists the open sites (Show, Close, New site);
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
  // The header opens All sites and projects (Rob, 20 Dec ~11:50); On the map is the side list's first pick.
  const openLib = async () => {
    if (await page.evaluate(() => !window.__toblerLibrary?.state().open)) await page.locator("#sitetree .sw-trigger").click();
    await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
    await page.waitForTimeout(300);
  };
  const onMap = async () => { await openLib(); await page.locator("#library .lib-pick[data-view='on-map']").click(); await page.waitForTimeout(200); };
  // Open a saved site from its project in the dialog.
  const openFromLib = async (id) => {
    await openLib();
    const pid = await page.evaluate((x) => { const s = window.__toblerLibrary.state().data.sites.find((k) => k.id === x); return s?.project != null ? String(s.project) : "none"; }, id);
    await page.locator(`#library .lib-pick[data-view="${pid}"]`).click();
    await page.locator(`#library .lib-site[data-site="${id}"] [data-op='lib-open-site']`).click();
  };
  const head = () => page.evaluate(() => ({ project: document.querySelector("#sitetree .sw-project")?.firstChild?.textContent || "", sub: document.querySelector("#sitetree .sw-sub")?.textContent || "" }));
  const libChecks = async (who) => {
    await openLib();
    const g = await page.evaluate(() => {
      const box = document.getElementById("library"), focus = (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ")[0];
      const view = window.__toblerLibrary.state().view, data = window.__toblerLibrary.state().data;
      const focusSite = data.sites.find((x) => x.name === focus);
      return { open: !box.hidden, dialog: box.getAttribute("role"), view: String(view), want: focusSite?.project != null ? String(focusSite.project) : "none",
        pop: !!document.querySelector(".sw-pop"), onMapN: document.querySelector("#library .lib-pick[data-view='on-map'] .n")?.textContent || "" };
    });
    check(g.open && g.dialog === "dialog" && !g.pop && g.view === g.want, `${who}: the header opens All sites and projects on the focused site's project (${g.view}), no floating list`);
    await page.locator("#library .lib-pick[data-view='on-map']").click();
    await page.waitForTimeout(200);
    const m = await page.evaluate(() => ({ rows: [...document.querySelectorAll("#library .lib-site.open")].map((li) => ({ name: li.querySelector("strong").textContent, focus: li.classList.contains("focus"), tag: li.querySelector(".lib-open")?.textContent || "", meta: li.querySelector(".lib-meta").textContent })),
      newSite: !!document.querySelector("#library [data-op='lib-new-site']"), shows: document.querySelectorAll("#library [data-op='lib-show-site']").length, closes: document.querySelectorAll("#library [data-op='lib-put-away']").length,
      count: document.querySelector("#library .lib-pick[data-view='on-map'] .n")?.textContent || "" }));
    check(m.rows.length && +m.count === m.rows.length && m.rows.filter((r) => r.focus && r.tag === "In focus").length === 1 && m.shows === m.rows.length && m.closes === m.rows.length && m.newSite,
      `${who}: On the map lists the open sites (${m.rows.map((r) => `${r.name}${r.focus ? "*" : ""}: ${r.meta}`).join("; ")}), one in focus, each with Show and Close, and New site`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const esc = await page.evaluate(() => ({ open: !document.getElementById("library").hidden, focus: document.activeElement?.classList.contains("sw-trigger") }));
    check(!esc.open && esc.focus, `${who}: Esc closes it and focus goes back to the header`);
  };
  const innerW = () => viewport.width;
  const state = () => page.evaluate(() => ({
    open: [...window.__ws.places.values()].map((p) => p.name).sort(),
    cards: [...document.querySelectorAll(".run")].map((c) => c.dataset.run),
    current: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ")[0],
    count: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ").at(-1),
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
  check(/Pick up where you left off\? Alpha: 1 site, 1 analysis/.test(await page.locator(".resume p").textContent()), `${label}, signed out: the resume card offers the working set, not the whole project (${await page.locator(".resume p").textContent()})`);
  await page.click(".resume [data-op='resume']");
  await ready(1);
  let s = await state();
  check(s.open.join() === "Alpha" && s.cards.join() === "R1" && s.current === "Alpha" && s.count === "1 open", `${label}, signed out: only the working set opens (${s.open.join()}; "${s.current}", ${s.count})`);
  let h = await head();
  check(h.project === "Linlithgow" && h.sub === "Alpha · 1 open", `${label}, signed out: the header names the project, then the site and how many are open ("${h.project}" / "${h.sub}")`);
  check(await page.evaluate(() => { const t = document.querySelector("#sitetree .sw-trigger"), c = t.querySelector(".chev").getBoundingClientRect(), r = document.getElementById("sitetree").getBoundingClientRect(); return t.getBoundingClientRect().width > r.width - 2 && r.right - c.right < 30; }), `${label}: the chevron sits at the right-hand end of the button`);
  await libChecks(`${label}, signed out`);
  await onMap();
  await page.screenshot({ path: `/tmp/switcher-${label}-out-open.png` });

  // Open Gamma from P2: on the page with its own R1, beside Alpha's, with no reload.
  const navs = []; page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
  await openFromLib(C);
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  s = await state();
  h = await head();
  check(h.project === "No project" && /\+1 project/.test(await page.locator("#sitetree .sw-extra").textContent().catch(() => "")) && h.sub === "Gamma · 2 open",
    `${label}, signed out: with Gamma (an unnamed browser project) in focus beside Alpha, "No project +1 project" ("${h.project}" / "${h.sub}")`);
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
  await onMap();
  await page.locator(`#library .lib-site[data-site="${A}"] [data-op='lib-put-away']`).click();
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.evaluate(() => window.__toblerLibrary.close());
  await page.waitForTimeout(1600);
  s = await state();
  pr = await projects();
  check(s.open.join() === "Delta,Gamma" && !s.ids.includes(A) && s.cards.join() === "R1" && pr.p1.places.includes("Alpha") && pr.p1.runs.length === 1,
    `${label}, signed out: Put away takes Alpha and its screen off the page; its project still holds both (${s.open.join()}; ${JSON.stringify(pr.p1)})`);
  check(await page.evaluate(() => /Closed Alpha\. It's saved in this browser/.test(document.querySelector("#conversation").textContent)), `${label}, signed out: a short note says it's kept and how to open it`);
  check(await page.evaluate(() => window.__ws.host.screening.runs?.size ?? [...window.__ws.runs.keys()].length) === 1, `${label}, signed out: the session holds only the open site's screen`);

  // Move to… on the map: Gamma (P2) into Linlithgow (P1) and back, named on its row each time.
  await onMap();
  const mv = async (to) => { await page.locator(`#library .lib-site[data-site="${C}"] select.lib-move`).selectOption({ label: to }); await page.waitForTimeout(900); };
  const gRow = () => page.evaluate((id) => { const li = document.querySelector(`#library .lib-site[data-site="${id}"]`); return { meta: li?.querySelector(".lib-meta")?.textContent || "", opts: [...(li?.querySelectorAll("select.lib-move option") || [])].map((o) => o.textContent) }; }, C);
  let g0 = await gRow();
  await mv("Linlithgow");
  let g1 = await gRow();
  pr = await projects();
  check(g0.meta.startsWith("Gamma ·") && g0.opts.join() === "Move to…,Linlithgow" && g1.meta.startsWith("Linlithgow ·") && pr.p1.places.includes("Gamma") && !(pr.p2?.places || []).includes("Gamma") && pr.p1.runs.some((r) => r.endsWith(":R1") && r.startsWith(C.slice(-2))),
    `${label}, signed out: On the map names each site's project and Move to… moves Gamma into Linlithgow with its R1 ("${g0.meta}" → "${g1.meta}")`);
  await mv("Gamma");
  pr = await projects();
  check((await gRow()).meta.startsWith("Gamma ·") && pr.p2.places.includes("Gamma") && !pr.p1.places.includes("Gamma"), `${label}, signed out: and back again`);
  await page.evaluate(() => window.__toblerLibrary.close());
  await page.waitForTimeout(400);

  // Above three: the page asks, and puts nothing away by itself.
  await page.evaluate((fs) => { for (const [i, f] of fs.entries()) window.__ws.host.addPlace({ feature: f, name: ["Epsilon", "Zeta"][i], origin: { method: "drawn" }, status: "accepted" }); }, [square(5), square(6)]);
  await page.waitForTimeout(1200);
  s = await state();
  const nudge = await page.locator(".ws-nudge").last().textContent().catch(() => "");
  check(s.open.length === 4 && /4 sites are open\. Close (Gamma|Delta)/.test(nudge), `${label}, signed out: with four open, the page asks about the oldest (${nudge.slice(0, 70)})`);
  await page.locator(".ws-nudge [data-op='nudge-keep']").last().click();
  await page.waitForTimeout(400);
  check((await state()).open.length === 4 && !(await page.locator(".ws-nudge").count()), `${label}, signed out: "Keep them all open" keeps all four (no hard cap)`);
  await page.screenshot({ path: `/tmp/switcher-${label}-out-four.png` });

  // Delete Zeta: it leaves its project; Alpha (put away) and Beta (never opened) stay.
  // The bin asks first (Rob's card, 20 Dec): yes.
  await page.evaluate(() => { const p = [...window.__ws.places.values()].find((x) => x.name === "Zeta"); p.card.querySelector('[data-op="delete"]').click(); });
  await page.locator("#ask-confirm[open] [data-op='ask-go']").click();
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
  await onMap();
  await page.screenshot({ path: `/tmp/switcher-${label}-out-reload.png` });
  await page.keyboard.press("Escape");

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
  h = await head();
  check(h.project === "Garvary" && / · 2 open$/.test(h.sub), `${label}, signed in: the header names the account project the focused site is in ("${h.project}" / "${h.sub}")`);
  await libChecks(`${label}, signed in`);
  await onMap();
  await page.screenshot({ path: `/tmp/switcher-${label}-in-open.png` });
  await page.keyboard.press("Escape");
  // Open West: its newest screen with a card, the earlier one held (slim); no reload.
  await openFromLib(ids.West);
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
  await onMap();
  await page.locator(`#library .lib-site[data-site="${ids.North}"] [data-op='lib-put-away']`).click();
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.evaluate(() => window.__toblerLibrary.close());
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
  // Close both: nothing open, saved sites still there, so the header stays and says so (Rob, 20 Dec ~13:10).
  for (const n of ["East", "West"]) {
    await panel();
    await onMap();
    await page.locator(`#library .lib-site[data-site="${ids[n]}"] [data-op='lib-put-away']`).click();
    await page.waitForFunction((k) => window.__ws.places.size === k, n === "East" ? 1 : 0, { timeout: 15000 });
    await page.evaluate(() => window.__toblerLibrary.close());
  }
  await page.waitForTimeout(800);
  { const e = await head(); const aria = await page.locator("#sitetree .sw-trigger").getAttribute("aria-label");
    check(e.project === "Projects and sites" && e.sub === "No sites open" && aria === "All sites and projects. No sites open", `${label}, signed in, nothing open: the header reads "Projects and sites" / "No sites open" ("${e.project}" / "${e.sub}"; ${aria})`); }
  await page.screenshot({ path: `/tmp/switcher-${label}-empty.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${results.filter((r) => r.startsWith("PASS")).length} of ${results.length} passed`);
if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
