// The library drawer (the working set, step 4, 19 Dec; design: the claude.ai project's claude/working-set-design-2026-12-19.md,
// "The library", mock-up B). Desktop and phone, signed out and signed in:
//   - "All sites and projects" in the switcher opens the drawer over the map (a full-screen sheet on a phone), saying
//     where things are kept; projects down the side with counts, "Not in a project" (signed in) and Archive;
//   - Move to project (a closed site and an open one; signed out, a stale save can't put it back), Rename (sites and
//     projects; a renamed browser project keeps its name through saves), Archive and Restore (sites, screens, projects:
//     restore brings back only what was archived with the project), New project, Delete (20 Dec: sites and projects,
//     live or archived, the card's bin too; a plain confirm for a site, the name typed for a project with sites; signed in
//     erased from the account now, the analyst's removals soft; signed out a stale save can't bring one back);
//   - Download sites (26 Dec): a project's sites as a zip, open and closed ones alike, with their notes; signed in, a site that
//     can't be read means no file, and it's said;
//   - an archived screen doesn't come onto the page when its site opens; restoring it brings it back;
//   - signed out nothing is sent; signed in the account changes and the browser's projects aren't listed.
// The page is served as https://beta.asktobler.com from the repo; /auth, /places and /working-set answered by tobler-web's
// own code on node:sqlite, R2 as a Map.
// Run: node --import ./scripts/route-local.mjs scripts/browser-library.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { headersFor } from "./web-headers.mjs";
import { handleAuth, COOKIE } from "../web/accounts/auth.mjs";
import { handlePlaces, putPlace, putRun } from "../web/accounts/places.mjs";
import { handleProjects, putWorkingSet, makeProject, listProjects } from "../web/accounts/projects.mjs";
import { autoConfirm } from "./confirm-go.mjs";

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
  const asked = []; // every confirm's words (Delete asks first: Rob's cards, 20 Dec)
  const stopConfirm = autoConfirm(page, asked); // Tobler's own confirm answers yes (scripts/confirm-go.mjs)
  await ctx.route(/openfreemap|nominatim|wikidata|overpass|tobler-api|noaa|emodnet|versatiles/, (r) => r.abort());
  await ctx.route(`${BASE}/**`, files);
  const panel = () => (label === "phone" ? page.evaluate(() => { const p = document.getElementById("panel"); p.classList.remove("collapsed"); p.classList.add("tall"); }) : null);
  const ready = async (n = 0) => { await page.waitForFunction((k) => window.__ws?.draw && window.__ws.places.size >= k, n, { timeout: 40000 }); await page.waitForTimeout(800); await panel(); };
  const onPage = () => page.evaluate(() => [...window.__ws.places.values()].map((p) => p.name).sort());
  const cards = () => page.evaluate(() => [...window.__ws.runs.values()].filter((e) => e.card).map((e) => e.record.tobler_run.id).sort());
  const projects = () => page.evaluate(async () => (await import("/js/projectstore.js")).allProjects().then((l) => Object.fromEntries(l.map((p) => [p.id, {
    name: p.name, archived: !!p.archived_at, places: p.places.map((x) => x.name + (x.archived_at ? "*" : "")).sort(), runs: p.runs.map((r) => r.tobler_run.id).sort(),
    away: p.places.flatMap((x) => x.runs_archived || []).length, left: Object.keys(p.left || {}).length }]))));
  // The drawer, by its own words on the page.
  const lib = () => page.evaluate(() => {
    const b = document.getElementById("library");
    return { shown: !!b && !b.hidden, where: b?.querySelector(".lib-where")?.textContent || "", status: b?.querySelector(".lib-status")?.hidden ? "" : b?.querySelector(".lib-status")?.textContent || "",
      side: [...(b?.querySelectorAll(".lib-pick:not([data-view='on-map'])") || [])].map((x) => `${x.querySelector(".name").textContent}:${x.querySelector(".n").textContent}`),
      title: b?.querySelector(".lib-head h3")?.textContent || "",
      sites: [...(b?.querySelectorAll(".lib-main .lib-site") || [])].map((x) => x.querySelector("strong").textContent + (x.classList.contains("open") ? "(open)" : "")) };
  });
  const site = (name) => page.locator(`#library .lib-site:has(strong:text-is("${name}"))`);
  const pick = (name) => page.locator(`#library .lib-pick:has(.name:text-is("${name}"))`).click();
  const settle = (ms = 900) => page.waitForFunction(() => !document.getElementById("library").hasAttribute("aria-busy"), null, { timeout: 20000 }).then(() => page.waitForTimeout(ms));
  const openDrawer = async () => {
    await panel();
    // The switcher can be redrawn (closed) by a save at any moment, so its button is pressed through the page.
    await page.waitForSelector("#sitetree [data-op='open-library']", { state: "attached", timeout: 20000 });
    await page.evaluate(() => document.querySelector("#sitetree [data-op='open-library']").click());
    await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
    await page.waitForTimeout(400);
  };

  // ---- signed out -------------------------------------------------------------------------------------------------
  // P1 "Alpha" holds Alpha (open, with R1) and Beta; P2 "Gamma" holds Gamma with R1 and R2. The working set is Alpha.
  await page.goto(BASE + "/");
  await ready();
  const A = uuid(1), B = uuid(2), C = uuid(3);
  const T1 = "2026-12-18T10:00:00.000Z", T2 = "2026-12-18T11:00:00.000Z";
  await page.evaluate(async ({ list }) => { const S = await import("/js/projectstore.js"); for (const p of list) await S.saveProject(p); localStorage.setItem("tobler.project", "p1"); localStorage.setItem("tobler.working-set", JSON.stringify([list[0].places[0].id])); },
    { list: [{ id: "p1", name: "Alpha", created_at: T1, updated_at: T1, counts: { Area: 2 }, places: [snap(A, 1, "Alpha"), { ...snap(B, 2, "Beta"), note: { text: "ECU00004736", link: "https://example.org/a" } }], runs: [runOn(A, "R1", 1, T1)] },
      { id: "p2", name: "Gamma", created_at: T2, updated_at: T2, counts: { Area: 1 }, places: [snap(C, 3, "Gamma")], runs: [runOn(C, "R1", 3, T1), runOn(C, "R2", 3, T2)] }] });
  await page.reload();
  await ready();
  await page.waitForSelector(".resume [data-op='resume']", { timeout: 20000 });
  await page.click(".resume [data-op='resume']");
  await ready(1);
  sent.length = 0;
  await openDrawer();
  let L = await lib();
  check(L.shown && /this browser only: 2 of 5 projects, up to 5 sites each/.test(L.where) && L.side.join() === "Gamma:1,Alpha:2,Archive:0" && L.title === "Alpha" && [...L.sites].sort().join() === "Alpha(open),Beta",
    `${label}, signed out: the drawer says where it's kept, lists projects with counts and the archive, and opens on the focused site's project (${L.side.join(" ")}; ${L.sites.join(", ")})`);
  await page.screenshot({ path: `/tmp/library-${label}-out.png` });

  // Download sites: Alpha as it is on the page (a note not saved yet), Beta from what's kept.
  const { unzipSync, strFromU8 } = await import("fflate");
  const download = async () => {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.locator("#library [data-op='lib-download']").click()]);
    const z = unzipSync(new Uint8Array(await readFile(await dl.path())));
    const text = (end) => strFromU8(z[Object.keys(z).find((k) => k.endsWith(end))]);
    await settle();
    return { name: dl.suggestedFilename(), files: Object.keys(z).map((k) => k.split("/")[1]).sort().join(), csv: text(".csv"), readme: text("README.txt"), said: (await lib()).status };
  };
  await page.evaluate(() => { [...window.__ws.places.values()].find((p) => p.name === "Alpha").note = { text: "Typed just now" }; });
  let got = await download();
  check(got.name === "tobler-alpha-sites.zip" && got.files === "README.txt,alpha.csv,alpha.gpkg,alpha.qgs" && /Alpha,Typed just now/.test(got.csv) && /Beta,ECU00004736,https:\/\/example.org\/a,Alpha/.test(got.csv) && /2 sites, as they were/.test(got.readme) && /^Saved tobler-alpha-sites\.zip/.test(got.said) && !sent.length,
    `${label}, signed out: Download sites saves the project's open and closed sites with their notes, and nothing is sent (${got.name}: ${got.files}; "${got.said}")`);
  await page.screenshot({ path: `/tmp/library-${label}-download.png` });

  // Rename a project; it keeps its name through a later save.
  await pick("Gamma");
  await page.locator("#library [data-op='lib-rename-project']").click();
  await page.locator("#library .lib-name input").fill("Fife farms");
  await page.locator("#library .lib-name [type='submit']").click();
  await settle();
  // Move Beta (not open) and Alpha (open) into it.
  await pick("Alpha");
  await site("Beta").locator(".lib-move").selectOption({ label: "Fife farms" });
  await settle();
  await site("Alpha").locator(".lib-move").selectOption({ label: "Fife farms" });
  await settle(1200);
  let pr = await projects();
  check(pr.p2.name === "Fife farms" && pr.p2.places.join() === "Alpha,Beta,Gamma" && pr.p1.places.length === 0 && pr.p2.runs.join() === "R1,R1,R2" && pr.p1.left === 2,
    `${label}, signed out: Move takes Beta and the open Alpha, with Alpha's screen, into the renamed project; the one they left keeps a mark (${JSON.stringify(pr)})`);
  // A save from this page after the move (an edit to Alpha) writes it to its new project only.
  await page.evaluate(() => { const p = [...window.__ws.places.values()].find((x) => x.name === "Alpha"); window.__ws.host.updatePlace("Alpha", { ...p.feature, geometry: { ...p.feature.geometry, coordinates: [p.feature.geometry.coordinates[0].map(([x, y]) => [x + 0.001, y])] } }, "moved a little"); });
  await page.waitForTimeout(1800);
  pr = await projects();
  check(pr.p1.places.length === 0 && pr.p2.places.filter((x) => x === "Alpha").length === 1 && pr.p2.name === "Fife farms",
    `${label}, signed out: a later save doesn't put Alpha back in the project it left, and the renamed project keeps its name (${JSON.stringify(pr)})`);

  // Archive Gamma's R1 (Gamma isn't open): marked in its record; listed under Archived screens.
  await openDrawer();
  await pick("Fife farms");
  await site("Gamma").locator(".lib-screens details").first().evaluate((d) => { d.open = true; });
  check(/Constraints screening · R1/.test(await site("Gamma").locator(".lib-screens").textContent()), `${label}, signed out: an analysis is listed by its kind and number (${await site("Gamma").locator(".lib-screens").textContent()})`);
  await site("Gamma").locator("[aria-label='Archive Constraints screening · R1 of Gamma']").click();
  await settle();
  pr = await projects();
  check(pr.p2.away === 1 && pr.p2.runs.includes("R1") && /Archived analyses \(1\)/.test(await site("Gamma").textContent()), `${label}, signed out: archiving a screen marks it and keeps it (${JSON.stringify(pr.p2)})`);
  // Open Gamma: only R2 comes onto the page; the drawer closes.
  await site("Gamma").locator("[data-op='lib-open-site']").click();
  await page.waitForFunction(() => window.__ws.places.size === 2, null, { timeout: 15000 });
  await page.waitForTimeout(800);
  L = await lib();
  let cs = await cards();
  check(!L.shown && (await onPage()).join() === "Alpha,Gamma" && cs.join() === "R1,R2" && !(await page.evaluate((c) => [...window.__ws.runs.values()].some((e) => e.record.tobler_run.place_id === c && e.record.tobler_run.id === "R1"), C)),
    `${label}, signed out: Open closes the drawer and brings Gamma in without its archived R1 (cards ${cs.join()})`);
  // Restore R1 while Gamma is open: it comes back onto the page.
  await openDrawer();
  await site("Gamma").locator(".lib-archived-screens").evaluate((d) => { d.open = true; });
  await site("Gamma").locator("[aria-label='Restore Constraints screening · R1 of Gamma']").click();
  await settle(1200);
  check(await page.evaluate((c) => [...window.__ws.runs.values()].some((e) => e.record.tobler_run.place_id === c && e.record.tobler_run.id === "R1"), C) && (await projects()).p2.away === 0,
    `${label}, signed out: restoring the screen brings it back onto the page`);

  // Archive Beta; it's in the archive; restore it.
  await site("Beta").locator("[data-op='lib-archive']").click();
  await settle();
  L = await lib();
  check(!L.sites.some((x) => x.startsWith("Beta")) && L.side.includes("Archive:1"), `${label}, signed out: an archived site leaves its project's list for the archive (${L.side.join(" ")})`);
  await pick("Archive");
  await site("Beta").locator("[data-op='lib-restore']").click();
  await settle();
  check((await projects()).p2.places.join() === "Alpha,Beta,Gamma", `${label}, signed out: Restore brings Beta back`);

  // New project: it's where new sites go.
  await page.locator("#library [data-op='lib-new-project']").click();
  await page.locator("#library .lib-name input").fill("Lothian");
  await page.locator("#library .lib-name [type='submit']").click();
  await settle();
  L = await lib();
  check(L.title === "Lothian" && (await page.locator("#library .lib-pick.on .tag").textContent()) === "new sites go here", `${label}, signed out: New project opens on it, marked as where new sites go (${L.side.join(" ")})`);
  await page.locator("#library .lib-close").click();
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Delta", origin: { method: "drawn" }, status: "accepted" }), square(4));
  await page.waitForTimeout(1600);
  pr = await projects();
  const lothian = Object.entries(pr).find(([, v]) => v.name === "Lothian");
  check(lothian && lothian[1].places.join() === "Delta", `${label}, signed out: a new site goes into the new project (${JSON.stringify(lothian?.[1])})`);

  // Archive Fife farms, with Alpha and Gamma open: they're put away first, then archived with it; restore brings back
  // only those archived with it (Beta, archived on its own first, stays archived).
  await openDrawer();
  await pick("Fife farms");
  await site("Beta").locator("[data-op='lib-archive']").click();
  await settle();
  await page.locator("#library [data-op='lib-archive-project']").click();
  await settle(1200);
  pr = await projects();
  check(pr.p2.archived && pr.p2.places.join() === "Alpha*,Beta*,Gamma*" && (await onPage()).join() === "Delta", `${label}, signed out: archiving a project puts its open sites away and archives them (${JSON.stringify(pr.p2)}; open ${(await onPage()).join()})`);
  L = await lib();
  check(L.title === "Archive" || L.side.some((x) => x.startsWith("Archive:")), `${label}, signed out: the archive lists the project`);
  await pick("Archive");
  await page.screenshot({ path: `/tmp/library-${label}-out-archive.png` });
  await page.locator("#library [data-op='lib-restore-project']").click();
  await settle();
  pr = await projects();
  check(!pr.p2.archived && pr.p2.places.join() === "Alpha,Beta*,Gamma", `${label}, signed out: Restore brings back the project and the sites archived with it, not Beta (${pr.p2.places.join()})`);
  // Delete (20 Dec, Rob's cards): an archived site from the archive, a kept live one, an open one by its card's bin, each
  // with a plain confirm naming its screens; a live project with sites only once its name is typed.
  await pick("Archive");
  asked.length = 0;
  await site("Beta").locator("[data-op='lib-delete']").click();
  await settle();
  pr = await projects();
  const leftOf = () => page.evaluate(async () => (await (await import("/js/projectstore.js")).loadProject("p2"))?.left || {});
  check(!pr.p2.places.some((x) => x.startsWith("Beta")) && (await leftOf())[B] === "deleted" && /^Delete Beta from this browser\? This can't be undone\./.test(asked[0] || ""),
    `${label}, signed out: Delete on an archived site asks, then removes it from its record with a mark (${pr.p2.places.join()}; asked "${(asked[0] || "").split("\n")[0]}")`);
  await pick("Fife farms");
  await site("Gamma").locator("[data-op='lib-delete']").click();
  await settle();
  pr = await projects();
  check(pr.p2.places.join() === "Alpha" && pr.p2.runs.join() === "R1" && /and its 2 analyses/.test(asked[1] || ""),
    `${label}, signed out: Delete on a kept site takes its screens with it, none left orphaned (${JSON.stringify(pr.p2)}; "${(asked[1] || "").split("\n")[0]}")`);
  await page.locator("#library .lib-close").click();
  await page.evaluate(() => { const p = [...window.__ws.places.values()].find((x) => x.name === "Delta"); p.card.querySelector('[data-op="delete"]').click(); });
  await page.waitForTimeout(1800);
  pr = await projects();
  const lothianNow = Object.values(pr).find((v) => v.name === "Lothian");
  check(!(await onPage()).includes("Delta") && lothianNow && !lothianNow.places.includes("Delta") && /^Delete Delta\?[\s\S]*You can undo this/.test(asked[2] || ""),
    `${label}, signed out: the card's bin asks first, then the site leaves the page and its record (${JSON.stringify(lothianNow)}; on page ${(await onPage()).join()}; asked ${asked.length}: ${(asked[2] || "").slice(0, 60)})`);
  await openDrawer();
  await pick("Fife farms");
  await page.locator("#library [data-op='lib-delete-project']").first().click();
  const typed = page.locator("#ask-confirm[open]");
  await typed.locator("input").fill("Fife");
  const offWhenWrong = await typed.locator("button.danger").isDisabled();
  await page.screenshot({ path: `/tmp/library-${label}-out-delete-project.png` });
  await typed.locator("input").fill(" fife FARMS ");
  check(offWhenWrong && !(await typed.locator("button.danger").isDisabled()) && /with its 1 site and 1 analysis\? This can't be undone\.[\s\S]*Type Fife farms to confirm/.test(await typed.textContent()),
    `${label}, signed out: a project with sites asks for its name; Delete stays off until it matches (case and spacing aside)`);
  await typed.locator("button.danger").click();
  await settle();
  pr = await projects();
  check(!pr.p2 && !sent.length, `${label}, signed out: deleting a live project removes it, and nothing was sent to Tobler's servers (${Object.keys(pr).join()}; ${sent.length} requests)`);
  // A later save from this page (another tab would do the same) doesn't make it again.
  await page.evaluate(() => window.__ws.host.addPlace({ feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [-3.4, 55.9] } }, name: "Echo", origin: { method: "drawn" }, status: "accepted" }));
  await page.waitForTimeout(1600);
  check(!(await projects()).p2, `${label}, signed out: a later save doesn't bring the deleted project back`);
  await page.keyboard.press("Escape");
  check(!(await lib()).shown, `${label}: Escape closes the drawer`);

  // ---- signed in ------------------------------------------------------------------------------------------------
  // Farms holds North (open) and West (two screens, not open); South is in no project.
  const uid = `u_libr${label}0000000000000`.slice(0, 24);
  const token = createHash("sha256").update("lib" + label).digest("base64url").slice(0, 43);
  const now = new Date().toISOString();
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(uid, `lib-${label}@example.com`, now);
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(createHash("sha256").update(token).digest("hex"), uid, now, new Date(Date.now() + 864e5).toISOString());
  const subj = `user:${uid}`;
  const o = label === "phone" ? 100 : 0;
  const ids = { North: uuid(31 + o), West: uuid(32 + o), South: uuid(33 + o) };
  const farms = (await makeProject({ db }, subj, { name: "Farms" })).id;
  let i = 30;
  for (const [name, id] of Object.entries(ids)) await putPlace({ db, bucket }, subj, id, { version: 0, body: { ...snap(id, ++i, name), ...(name === "South" ? {} : { tags: [farms] }), runs: [] } });
  const w1 = await putRun({ db, bucket }, subj, ids.West, JSON.stringify(runOn(ids.West, "R1", 32, T1)));
  const w2 = await putRun({ db, bucket }, subj, ids.West, JSON.stringify(runOn(ids.West, "R2", 32, T2)));
  await putPlace({ db, bucket }, subj, ids.West, { version: 1, body: { ...snap(ids.West, 32, "West"), tags: [farms], runs: [w1.hash, w2.hash], screened_at: T2 } });
  await putWorkingSet({ db }, subj, [ids.North]);
  // West's index row says no analyses (a row saved before the brief column, or by an older page): the drawer must go by
  // the analyses it reads, not the brief (Rob, 20 Dec ~14:10: Houston Heights read "No analyses yet" over its R4).
  sql.prepare("UPDATE places SET brief = ? WHERE id = ?").run(JSON.stringify({ kind: null, scale: null, screens: 0 }), ids.West);
  signedIn = true;
  await ctx.addCookies([{ name: COOKIE, value: token, url: BASE, httpOnly: true, secure: true, sameSite: "Lax" }]);
  await page.reload();
  await ready(1);
  await page.waitForTimeout(800);
  await openDrawer();
  await page.waitForSelector("#library .lib-site:has(strong:text-is('West')) .lib-screens", { timeout: 15000 });
  L = await lib();
  check(L.where === "Saved in your account." && L.side.join() === "Farms:2,No project:1,Archive:0" && [...L.sites].sort().join() === "North(open),West" && !L.side.some((x) => /Lothian|Alpha|Gamma/.test(x)),
    `${label}, signed in: the drawer lists the account's projects, not the browser's (${L.side.join(" ")}; ${L.sites.join(", ")})`);
  { const m = await site("West").locator(".lib-meta").first().textContent(); check(/2 analyses, newest/.test(m) && !/No analyses yet/.test(m), `${label}, signed in: a closed site's screens and newest date come from its analyses, even when its index row says none (${m})`); }
  const tagOf = (view) => page.locator(`#library .lib-pick[data-view="${view}"] .tag`).textContent().catch(() => "");
  check((await tagOf("none")) === "new sites go here" && !(await tagOf(farms)), `${label}, signed in: until a project is picked, new sites go into "Not in a project"`);
  await page.screenshot({ path: `/tmp/library-${label}-in.png` });
  const body = (id) => JSON.parse(objects.get(sql.prepare("SELECT body_key FROM places WHERE id = ?").get(id).body_key));
  // Download sites: a closed site is read from the account; one that can't be read means no file at all, and it's said.
  got = await download();
  check(got.name === "tobler-farms-sites.zip" && /\nNorth,/.test(got.csv) && /\nWest,/.test(got.csv) && !/South/.test(got.csv), `${label}, signed in: Download sites has Farms' open and closed sites and no other (${got.name}; "${got.said}")`);
  await page.route(`**/places/${ids.West}`, (r) => r.fulfill({ status: 503, body: "{}" }));
  let saved = 0; const count = () => { saved++; }; page.on("download", count);
  await page.locator("#library [data-op='lib-download']").click();
  await page.waitForFunction(() => /Nothing was downloaded: West couldn't be read/.test(document.querySelector("#library .lib-status").textContent), null, { timeout: 15000 }).catch(() => {});
  check(/Nothing was downloaded: West couldn't be read/.test((await lib()).status) && saved === 0, `${label}, signed in: a site that can't be read stops the download and is named ("${(await lib()).status}")`);
  page.off("download", count); await page.unroute(`**/places/${ids.West}`);
  // Move South into Farms; rename West (closed); archive West's R1.
  await pick("No project");
  await site("South").locator(".lib-move").selectOption({ label: "Farms" });
  await settle();
  await pick("Farms");
  await site("West").locator("[data-op='lib-rename']").click();
  const westRow = page.locator(`#library .lib-site[data-site="${ids.West}"]`);
  await westRow.locator(".lib-name input").fill("West field");
  await westRow.locator(".lib-name [type='submit']").click();
  await settle();
  await site("West field").locator(".lib-screens details").first().evaluate((d) => { d.open = true; });
  check(/Constraints screening · R1/.test(await site("West field").locator(".lib-screens").textContent()), `${label}, signed in: an analysis is listed by its kind and number, from its slim copy (${await site("West field").locator(".lib-screens").textContent()})`);
  await page.screenshot({ path: `/tmp/library-${label}-in-analyses.png` });
  await site("West field").locator("[aria-label='Archive Constraints screening · R1 of West field']").click();
  await settle();
  check(body(ids.South).tags?.[0] === farms && body(ids.West).name === "West field" && body(ids.West).runs_archived?.[0] === w1.hash && body(ids.West).runs.length === 2,
    `${label}, signed in: Move, Rename and a screen's Archive change the account's bodies (${body(ids.South).tags}, ${body(ids.West).name}, ${body(ids.West).runs_archived?.length} archived)`);
  // Archive North (open): put away, then archived in the account.
  await site("North").locator("[data-op='lib-archive']").click();
  await settle(1500);
  check(!(await onPage()).includes("North") && !!body(ids.North).archived_at, `${label}, signed in: archiving the open North puts it away and archives it in the account`);
  // Archive Farms; restore brings back South and West field, not North (archived on its own first).
  await page.locator("#library [data-op='lib-archive-project']").click();
  await settle();
  check(!!body(ids.South).archived_at && !!body(ids.West).archived_at, `${label}, signed in: archiving Farms archives its sites`);
  await pick("Archive");
  await page.screenshot({ path: `/tmp/library-${label}-in-archive.png` });
  await page.locator("#library [data-op='lib-restore-project']").click();
  await settle();
  check(!body(ids.South).archived_at && !body(ids.West).archived_at && !!body(ids.North).archived_at, `${label}, signed in: restoring Farms brings back what was archived with it, not North`);
  // Delete North from the archive (20 Dec): erased from the account at once, a nameless tombstone left.
  await pick("Archive");
  asked.length = 0;
  await site("North").locator("[data-op='lib-delete']").click();
  await settle();
  const northRow = sql.prepare("SELECT name, deleted_at, erased_at FROM places WHERE id = ?").get(ids.North);
  check(northRow.deleted_at && northRow.erased_at && northRow.name === "" && ![...objects.keys()].some((k) => k.startsWith(`p/${ids.North}/`)) && /from your account\? This can't be undone\.[\s\S]*stop working/.test(asked[0] || ""),
    `${label}, signed in: Delete on an archived site erases it from the account at once (${JSON.stringify(northRow)})`);
  // A new project, archived and deleted with its site.
  await page.locator("#library [data-op='lib-new-project']").click();
  await page.locator("#library .lib-name input").fill("Coast");
  await page.locator("#library .lib-name [type='submit']").click();
  await settle();
  await pick("Farms");
  await site("South").locator(".lib-move").selectOption({ label: "Coast" });
  await settle();
  await pick("Coast");
  await page.locator("#library [data-op='lib-archive-project']").click();
  await settle();
  await pick("Archive");
  await page.locator("#library .lib-archived-projects [data-op='lib-delete-project']").click();
  await page.locator("#ask-confirm[open] input").fill("Coast");
  await page.locator("#ask-confirm[open] button.danger").click();
  await settle();
  const southGone = !!sql.prepare("SELECT erased_at FROM places WHERE id = ?").get(ids.South).erased_at && ![...objects.keys()].some((k) => k.startsWith(`p/${ids.South}/`));
  check(southGone && !(await listProjects(db, subj)).some((p) => p.name === "Coast"), `${label}, signed in: Delete from the archive removes the project and its site from the account`);
  // Open West field from the drawer: only R2 comes (R1 is archived).
  await pick("Farms");
  await site("West field").locator("[data-op='lib-open-site']").click();
  await page.waitForFunction(() => [...window.__ws.places.values()].some((p) => p.name === "West field"), null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const west = await page.evaluate((w) => [...window.__ws.runs.values()].filter((e) => e.record.tobler_run.place_id === w).map((e) => e.record.tobler_run.id), ids.West);
  check(west.join() === "R2", `${label}, signed in: an archived screen doesn't come onto the page with its site (${west.join()})`);
  // The analyst's context (step 5): West field (renamed while closed) is described with only R2; North (archived) and
  // the archived R1 are nowhere in it.
  const said = await page.evaluate(() => window.__ws.summary());
  console.log(`    the analyst reads:\n${said.split("\n").map((l) => `      ${l}`).join("\n")}`);
  check(/^- West field\b/m.test(said) && /^- R2 of West field \(screened as [^)]+\): /m.test(said) && !/^- R1\b/m.test(said) && !/\bNorth\b/.test(said),
    `${label}, signed in: the analyst's summary describes West field with R2 only, named by its site now (renamed while closed), nothing archived`);
  // Rob's cards (19 Dec ~21:10). Farms was picked last: a site made now goes into it.
  check((await tagOf(farms)) === "new sites go here" && !(await tagOf("none")), `${label}, signed in: picking Farms makes it where new sites go`);
  await page.evaluate(() => window.__toblerLibrary.close());
  const SQ = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.5, 55.9], [-3.49, 55.9], [-3.49, 55.91], [-3.5, 55.91], [-3.5, 55.9]]] } };
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Fresh field", status: "accepted", origin: { method: "drawn" } }), SQ);
  let fresh = null;
  for (let k = 0; k < 40 && !fresh; k++) { await page.waitForTimeout(300); fresh = sql.prepare("SELECT p.id FROM places p JOIN tuples t ON t.object = 'place:' || p.id WHERE p.name = 'Fresh field' AND t.subject = ?").get(subj); }
  check(fresh && body(fresh.id).tags?.[0] === farms, `${label}, signed in: a site made now goes into the project last picked in the drawer (${fresh ? JSON.stringify(body(fresh.id).tags) : "not saved"})`);
  // Open all: two more Farms sites, kept and not open; above three open, the nudge asks.
  const more = [uuid(41 + o), uuid(42 + o)];
  for (const [k, id] of more.entries()) await putPlace({ db, bucket }, subj, id, { version: 0, body: { ...snap(id, 41 + k, `Farm ${k + 1}`), tags: [farms], runs: [] } });
  await page.reload();
  await ready(1);
  await openDrawer();
  await pick("Farms");
  await settle();
  const allBtn = page.locator("#library [data-op='lib-open-all']");
  const allText = await allBtn.textContent().catch(() => "");
  await page.screenshot({ path: `/tmp/library-${label}-open-all.png` });
  const openBefore = (await onPage()).length;
  // Farms holds West field, Fresh field and the two farms; whichever aren't open after the reload are offered.
  const keptFarms = 4 - (await onPage()).filter((n) => ["West field", "Fresh field", "Farm 1", "Farm 2"].includes(n)).length;
  check(new RegExp(`Open all \\(${keptFarms}\\)`).test(allText) && keptFarms >= 2, `${label}, signed in: a project with kept sites offers Open all, counting those not open (${allText}; ${keptFarms} kept)`);
  await allBtn.click();
  await page.waitForFunction((n) => window.__ws.places.size >= n, openBefore + keptFarms, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const nowOpen = await onPage();
  const nudgeShown = await page.locator(".ws-nudge").count();
  await page.screenshot({ path: `/tmp/library-${label}-open-all-done.png` });
  check(["West field", "Fresh field", "Farm 1", "Farm 2"].every((n) => nowOpen.includes(n)) && !(await lib()).shown && (nowOpen.length <= 3 || nudgeShown === 1),
    `${label}, signed in: Open all opens the project's kept sites and closes the drawer; above three the nudge asks (${nowOpen.join(", ")}; nudge ${nudgeShown})`);
  // The card's bin and the analyst's removal are both soft signed in (hidden now, erased after 7 days; the bin since 1 Jan).
  const f1 = more[0], f2 = more[1];
  await page.evaluate(() => { const p = [...window.__ws.places.values()].find((x) => x.name === "Farm 1"); p.card.querySelector('[data-op="delete"]').click(); });
  await page.evaluate(() => window.__ws.host.removePlace("Farm 2", { by: "analyst", reason: "not needed" }));
  let r1 = null;
  for (let k = 0; k < 40; k++) { await page.waitForTimeout(300); r1 = sql.prepare("SELECT deleted_at, erase_after, erased_at FROM places WHERE id = ?").get(f1); if (r1?.deleted_at && sql.prepare("SELECT deleted_at FROM places WHERE id = ?").get(f2)?.deleted_at) break; }
  const r2 = sql.prepare("SELECT deleted_at, erase_after, erased_at FROM places WHERE id = ?").get(f2);
  check(r1?.deleted_at && !r1.erased_at && Date.parse(r1.erase_after) - Date.parse(r1.deleted_at) >= 6.9 * 864e5 && [...objects.keys()].some((k) => k.startsWith(`p/${f1}/`)), `${label}, signed in: the card's bin, confirmed, hides the site now and keeps it 7 days for its Undo (${JSON.stringify(r1)})`);
  check(r2?.deleted_at && !r2.erased_at && Date.parse(r2.erase_after) - Date.parse(r2.deleted_at) >= 6.9 * 864e5 && [...objects.keys()].some((k) => k.startsWith(`p/${f2}/`)),
    `${label}, signed in: the analyst's removal is soft: hidden now, its data kept for the 7 days (${JSON.stringify(r2)})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  stopConfirm();
  await ctx.close();
}
await browser.close();
console.log(`\n${results.filter((r) => r.startsWith("PASS")).length} of ${results.length} passed`);
if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
