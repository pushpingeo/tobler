// H28 (Rob, 18 Dec ~21:35): signed out, the browser keeps at most 5 projects of 5 sites each. At the cap Tobler stops
// and offers sign-in; nothing is deleted; a browser already over keeps and uses everything; a project can be archived
// and then deleted from the archive (the library drawer, 19 Dec; asked first) to make room. Only where accounts exist: with nowhere to sign in, no cap. Desktop and phone.
// The page is served as https://beta.asktobler.com from the repo, /auth/me answered here.
// Run: node --import ./scripts/route-local.mjs scripts/browser-cap.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { headersFor } from "./web-headers.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const BASE = "https://beta.asktobler.com";
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown", ".geojson": "application/json", ".txt": "text/plain" };

let accounts = true; // what /auth/me says
async function files(route) {
  const u = new URL(route.request().url());
  if (u.pathname === "/auth/me") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(accounts ? { available: true, signed_in: false } : { available: false, signed_in: false }) });
  if (u.pathname.startsWith("/auth/") || u.pathname.startsWith("/places") || u.pathname === "/logs") return route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Sign in"}' });
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  try {
    const body = await readFile(ROOT + p);
    await route.fulfill({ status: 200, body, contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) });
  } catch { await route.fulfill({ status: 404, body: "not found" }); }
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const square = (i) => { const x = r6(-3.6 + i * 0.02), y = 55.97; return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [r6(x + 0.01), y], [r6(x + 0.01), r6(y + 0.01)], [x, r6(y + 0.01)], [x, y]]] } }; };
const snap = (id, i) => ({ id, name: `Site ${i}`, alias: `Area ${i}`, kind: "Area", feature: square(i), status: "accepted", origin: { method: "drawn" }, edits: [] });
const proj = (id, n, t) => ({ id, name: `Project ${id}`, created_at: t, updated_at: t, places: Array.from({ length: n }, (_, i) => snap(`00000000-0000-4000-8000-${id.padStart(4, "0")}0000000${i}`, i + 1)), runs: [], counts: { Point: 0, Line: 0, Area: n } });

// A real full record on project a's first site, with a layer brought in after it (step 2's fill from older screens).
import { readFileSync } from "node:fs";
const REC = (({ record, ...r }) => record || r)(JSON.parse(readFileSync(new URL("../test/fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8")));
function withRun(pr) {
  const rec = structuredClone(REC);
  rec.tobler_run.id = "R7"; rec.tobler_run.place_id = pr.places[0].id;
  rec.tobler_run.added = [{ atlas_id: "atlas-wrecks", dataset: "Worldwide wreck locations", publisher: "EMODnet", licence: "CC BY 4.0", licence_class: "open", topic: "heritage", for: "shipwrecks", checked_at: "2026-12-01T09:00:00Z", count: 2, inside: 0 }];
  return { ...pr, runs: [rec] };
}
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ctx.route(/openfreemap|nominatim|wikidata|overpass|tobler-api|noaa|emodnet/, (r) => r.abort());
  await ctx.route(`${BASE}/**`, files);
  const panel = () => (label === "phone" ? page.evaluate(() => document.getElementById("panel").classList.remove("collapsed")) : null);
  const ready = async () => { await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 }); await page.waitForTimeout(600); await panel(); };
  const cardText = () => page.evaluate(() => document.querySelector(".cap-card:last-of-type")?.textContent || "");
  const capCards = () => page.locator(".cap-card").count();
  const drawMode = async () => {
    if (!(await page.locator(".tools").isVisible())) await page.click("#drawbtn");
    await page.click('.tools [data-mode="polygon"]');
    await page.waitForTimeout(200);
    const mode = await page.evaluate(() => window.__ws.draw.getMode());
    await page.evaluate(() => window.__ws.draw.setMode("select"));
    return mode;
  };
  const projects = () => page.evaluate(async () => (await import("/js/projectstore.js")).allProjects().then((l) => l.map((p) => ({ id: p.id, places: p.places.length }))));

  // Five projects in the browser, none open (a fresh page): a sixth can't start.
  await page.goto(BASE + "/");
  await ready();
  const T = "2026-12-18T10:00:00.000Z";
  await page.evaluate(async ({ list }) => { const S = await import("/js/projectstore.js"); for (const p of list) await S.saveProject(p); localStorage.removeItem("tobler.project"); },
    { list: [withRun(proj("a", 5, T)), proj("b", 1, T), proj("c", 2, T), proj("d", 1, T), proj("e", 7, T)] });
  await page.reload();
  await ready();
  check(await drawMode() !== "polygon" && /keeps up to 5 projects of 5 sites each/.test(await cardText()) && /holds 5 projects already/.test(await cardText()) && /Nothing has been deleted/.test(await cardText()),
    `${label}: five projects held, a new one can't start: drawing doesn't begin and the card says why (${(await cardText()).slice(0, 90)}…)`);
  let threw = "";
  try { await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Sixth", origin: { method: "drawn" } }), square(9)); } catch (e) { threw = e.message; }
  check(/keeps up to 5 projects/.test(threw) && await page.evaluate(() => window.__ws.places.size) === 0, `${label}: the analyst's tools are refused the same way, with the words as the tool's error, and nothing is made`);
  check((await projects()).length === 5, `${label}: nothing was saved as a sixth project`);
  // New project at the cap (the library drawer, 19 Dec): refused, with the same words, and nothing is made.
  await page.evaluate(() => window.__toblerLibrary.open());
  await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
  await page.locator("#library [data-op='lib-new-project']").click();
  await page.locator("#library .lib-name input").fill("A sixth");
  await page.locator("#library .lib-name [type='submit']").click();
  await page.waitForTimeout(900);
  const libSaid = await page.locator("#library .lib-status").textContent();
  check(/holds 5 projects already/.test(libSaid) && (await projects()).length === 5, `${label}: New project in the library at the cap is refused with the cap's words; nothing is made (${libSaid.slice(0, 80)})`);
  await page.evaluate(() => window.__toblerLibrary.close());
  // Sign in from the card: Settings opens at the Account box.
  await page.locator(".cap-card").last().locator('[data-op="cap-signin"]').click();
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.querySelector("dialog[open]")?.contains(document.getElementById("account")) ?? false), `${label}: "Sign in to keep more" opens Settings with the Account box`);
  await page.keyboard.press("Escape");

  // A full project (5 sites): it opens with all five; a sixth site isn't added.
  await page.evaluate(() => { localStorage.setItem("tobler.project", "a"); sessionStorage.setItem("tobler-open-project", "a"); });
  await page.reload();
  await ready();
  check(await page.evaluate(() => window.__ws.places.size) === 5, `${label}: a full project opens with its five sites`);
  // Step 2: its screen brought a layer in before places kept them; on opening, the site gets it once, marked.
  const filled = await page.evaluate(() => [...window.__ws.places.values()].flatMap((p) => (p.layers || []).map((l) => `${p.name}|${l.dataset}|${l.from_run}`)));
  check(filled.join() === "Site 1|Worldwide wreck locations|R7", `${label}: an older site gets its brought-in layer once from its screen (${filled.join("; ") || "none"})`);
  check(await drawMode() !== "polygon" && /This project holds 5 sites, so no more can be added/.test(await cardText()) && !/start a new project/.test(await cardText()),
    `${label}: in a full project drawing doesn't begin; the card says so (and doesn't offer a new project while five are held)`);

  // Over already (7 sites, from before the cap): opens with all seven, usable, no more added.
  await page.evaluate(() => { localStorage.setItem("tobler.project", "e"); sessionStorage.setItem("tobler-open-project", "e"); });
  await page.reload();
  await ready();
  check(await page.evaluate(() => window.__ws.places.size) === 7 && /more than that already \(it keeps them all\)/.test(await (async () => { await drawMode(); return cardText(); })()),
    `${label}: a project already over the cap opens with all 7 sites and keeps them; a new one isn't added`);

  // Making room (the library drawer, 19 Dec): a project is archived, then deleted from the archive, asked first. Since
  // 20 Dec (Rob's cards, delete for good) a live project has Delete too, asked first.
  await panel();
  await page.evaluate(() => window.__toblerLibrary.open());
  await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
  check(await page.locator("#library [data-op='lib-delete-project']").count() > 0, `${label}: a live project has Delete in the library too (20 Dec)`);
  await page.locator("#library .lib-pick:has(.name:text-is('Project b'))").click();
  await page.locator("#library [data-op='lib-archive-project']").click();
  await page.waitForTimeout(900);
  check((await projects()).length === 5, `${label}: archiving a project keeps it (it still counts towards the five)`);
  await page.locator("#library .lib-pick[data-view='archive']").click();
  // A project that holds sites asks for its name to be typed (20 Dec, Rob's cards): Cancel deletes nothing.
  await page.locator("#library [data-op='lib-delete-project']").click();
  const typed = page.locator("#library [data-op='lib-delete-confirm']");
  await typed.locator("button", { hasText: "Cancel" }).click();
  await page.waitForTimeout(400);
  check((await projects()).length === 5, `${label}: saying no to Delete deletes nothing`);
  await page.locator("#library [data-op='lib-delete-project']").click();
  check(/can't be undone/.test(await typed.textContent()), `${label}: the confirm says what goes and that it can't be undone`);
  await typed.locator("input").fill("Project b");
  await typed.locator("button.danger").click();
  await page.waitForTimeout(900);
  check((await projects()).length === 4, `${label}: saying yes deletes that project from this browser`);
  await page.screenshot({ path: `/tmp/cap-${label}-tree.png` });
  await page.evaluate(() => window.__toblerLibrary.close());
  // Now a fresh page has room: drawing begins.
  await page.evaluate(() => localStorage.removeItem("tobler.project"));
  await page.reload();
  await ready();
  const cardsBefore = await capCards();
  check(await drawMode() === "polygon" && await capCards() === cardsBefore, `${label}: with four projects held, a new one can start (drawing begins, no card)`);
  // A project with room: three sites from a file at once, when only two fit, are refused whole (never half-way).
  await page.evaluate((fs) => { for (const [i, f] of fs.entries()) window.__ws.host.addPlace({ feature: f, name: `New ${i + 1}`, origin: { method: "drawn" }, status: "accepted" }); }, [square(20), square(21), square(22)]);
  check(await page.evaluate(() => window.__ws.places.size) === 3, `${label}: in a new project, sites can be added up to the cap (3 so far)`);
  const words = await page.evaluate(() => window.__ws.host.roomForSites(3));
  check(/There's room for 2 more here, and this would add 3/.test(words || ""), `${label}: three more at once, with room for two: refused whole, and the words say so`);
  await page.screenshot({ path: `/tmp/cap-${label}-card.png` });
  // The new project and the earlier ones are all in the library, the one with a screen saying so.
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__toblerLibrary.open());
  await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
  const side = await page.evaluate(() => [...document.querySelectorAll("#library .lib-pick:not([data-view='on-map']) .name")].map((x) => x.textContent));
  check(side.length === 6 && side.at(-1) === "Archive", `${label}: the library lists the five projects and the archive (${side.join(", ")})`);
  check(await page.evaluate(() => window.__toblerLibrary.state().data.sites.some((x) => x.screens === 1 && x.newest)), `${label}: a site's screen count and newest date are in the library`);
  await page.evaluate(() => window.__toblerLibrary.close());
  check(errors.length === 0, `${label}: no page errors (${errors.slice(0, 2).join(" | ") || "none"})`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
