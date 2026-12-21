// The MCP map view in a stand-in host: the page in a sandboxed frame, a host built on the MCP Apps SDK's own host side
// (AppBridge, the code real hosts use), and Tobler's real engine behind the page's tool calls (offline: no model, no
// network). The basemap is a blank stand-in style (this workspace can't reach OpenFreeMap). Proves the page and its
// handshake against the SDK, not what a real host allows: Rob's try in claude.ai and ChatGPT does that.
//   node scripts/browser-mcp-map.mjs [chrome path]    (needs the private skills at worker/private)
// Two CSPs: CSP=strict leaves worker-src out (MapLibre then parses nothing; the page paints on an overlay). A phone-
// sized frame is tried too.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { createEngine } from "../mcp/engine.mjs";
import { withManifest } from "./private-skills.mjs";
import { mapHtml } from "../mcp/apps.mjs";
import { shareCode } from "../js/share.js";
import { offline } from "../test/epsg-offline.mjs";

const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const OUT = "/tmp/browser-mcp-map"; mkdirSync(OUT, { recursive: true });
const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8"))));
const engine = createEngine({ readCore, callClaude: async () => { throw new Error("no model here"); }, atlas: async () => { throw new Error("offline"); }, epsg: offline(), fetchFn: async () => { throw new Error("offline"); } });
// The fixture predates 3 Dec's recorded grid units; a run today has them (invariant 11), and the map sheet needs them.
const rec = JSON.parse(readFileSync("test/fixtures/runs/granary-wind-farm.json", "utf8"));
rec.tobler_run.presentation_crs.axis_units = "metre";
const run = await shareCode(rec);
// The SDK's host side, bundled for the stand-in page.
const HOST_JS = (await build({ stdin: { contents: `export { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";`, resolveDir: process.cwd() }, bundle: true, format: "iife", globalName: "HB", write: false, platform: "browser", logLevel: "error" })).outputFiles[0].text;

const page0 = mapHtml(readFileSync("mcp/app/map.html", "utf8"), { js: readFileSync("js/vendor/maplibre-gl.js", "utf8"), css: readFileSync("js/vendor/maplibre-gl.css", "utf8"), viewJs: readFileSync("js/vendor/mcp-view.js", "utf8") });
const csp = (strict) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://tiles.openfreemap.org; img-src https://tiles.openfreemap.org data: blob:; font-src https://tiles.openfreemap.org;${strict ? "" : " worker-src blob:;"}">`;
const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef0ea" } }] };
// A small BNG GeoJSON red line, dropped on the map: read and placed by Tobler's engine, not the page.
const BNG_SQUARE = JSON.stringify({ type: "FeatureCollection", crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::27700" } },
  features: [{ type: "Feature", properties: { name: "Red line" }, geometry: { type: "Polygon", coordinates: [[[300000, 677000], [300200, 677000], [300200, 677200], [300000, 677200], [300000, 677000]]] } }] });

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures++; };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function host({ structured, strict = false, label, phone = false, caps = null }) {
  const vw = phone ? 390 : 900, fw = phone ? 370 : 760;
  // No emulated pixel ratio on the phone (21 Dec): Chrome 159 gives a cross-origin frame half its size under one (innerWidth
  // 185 in a 370 px frame), so a drag landed off the map; Chrome 158 never passed the ratio to such a frame at all, so
  // the view has always been checked at 1. A real ratio of 2 (--force-device-scale-factor) sizes the frame correctly in both.
  const ctx = await browser.newContext({ viewport: { width: vw, height: 820 }, deviceScaleFactor: 1, hasTouch: phone });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://host.example" });
  await ctx.route("https://tiles.openfreemap.org/**", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(BLANK) }));
  const html = page0.replace("<head>", `<head>${csp(strict)}`);
  await ctx.route("https://host.example/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><body style="margin:0"><iframe id="v" sandbox="allow-scripts allow-same-origin" allow="clipboard-write" style="width:${fw}px;height:700px;border:0"></iframe></body>` }));
  await ctx.route("https://view.example/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
  const page = await ctx.newPage();
  const seen = { context: [], messages: [], links: [], calls: [], sizes: [], downloads: [] };
  const desk = { places: [] };
  await page.exposeFunction("toolCall", async (name, args) => {
    seen.calls.push(name);
    const ok = (out) => ({ content: [{ type: "text", text: "ok" }], structuredContent: out.result });
    try {
      if (name === "map_layers") return ok(await engine.call("map_layers", args.run_id ? { ...args, base: "https://asktobler.com" } : args, desk, { code: args.run_id ? run.code : null }));
      if (name === "save_drawn_site" || name === "site_from_file") return ok(await engine.call(name, args, desk));
      if (name === "map_sheet") return ok(await engine.call("map_sheet", args, { places: [] }, { code: run.code }));
      if (name === "store_picture") return { content: [], structuredContent: { url: "https://mcp.example/img/x.png" } };
      if (name === "view_report") return { content: [], structuredContent: { noted: 1 } };
      return { isError: true, content: [{ type: "text", text: `unknown ${name}` }] };
    } catch (e) { return { isError: true, content: [{ type: "text", text: e.message }] }; }
  });
  await page.exposeFunction("hostSaw", (kind, v) => { seen[kind].push(v); });
  await page.goto("https://host.example/");
  await page.addScriptTag({ content: HOST_JS });
  await page.evaluate(async ({ structured, phone, caps }) => {
    const f = document.getElementById("v");
    f.src = "https://view.example/";
    const bridge = new HB.AppBridge(null, { name: "stand-in", version: "0" },
      caps || { serverTools: {}, openLinks: {}, downloadFile: {}, message: { text: {} }, updateModelContext: { text: {} }, sandbox: { permissions: { clipboardWrite: {} } } },
      { hostContext: { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], theme: "light", platform: phone ? "mobile" : "web",
        deviceCapabilities: { touch: phone, hover: !phone }, containerDimensions: { width: phone ? 370 : 760, maxHeight: 900 } } });
    bridge.oncalltool = async (p) => window.toolCall(p.name, p.arguments || {});
    bridge.onupdatemodelcontext = async (p) => { await window.hostSaw("context", p); return {}; };
    bridge.onmessage = async (p) => { await window.hostSaw("messages", p); return {}; };
    bridge.ondownloadfile = async (p) => { const c = p.contents?.[0]?.resource; await window.hostSaw("downloads", { uri: c?.uri, mime: c?.mimeType, bytes: (c?.blob || "").length }); return {}; };
    bridge.onopenlink = async (p) => { await window.hostSaw("links", p.url); return {}; };
    bridge.onrequestdisplaymode = async (p) => { bridge.setHostContext({ displayMode: p.mode }); return { mode: p.mode }; };
    bridge.onsizechange = (p) => { window.hostSaw("sizes", p); };
    bridge.oninitialized = () => { bridge.sendToolInput({ arguments: {} }); bridge.sendToolResult({ content: [{ type: "text", text: "x" }], structuredContent: structured }); };
    await new Promise((ok) => f.addEventListener("load", ok, { once: true }));
    await bridge.connect(new HB.PostMessageTransport(f.contentWindow, f.contentWindow));
    window.bridge = bridge;
  }, { structured, phone, caps });
  const frame = () => page.frames().find((x) => x.url() === "https://view.example/");
  for (let i = 0; i < 50 && !frame(); i++) await page.waitForTimeout(100);
  const fr = frame();
  const diag = async () => fr.evaluate(() => document.getElementById("diag").textContent);
  const waitDiag = async (re, ms = 20000) => { for (let t = 0; t < ms; t += 250) { if (re.test(await diag())) return true; await page.waitForTimeout(250); } return false; };
  const mapBox = async () => { const b = await (await fr.$("#map")).boundingBox(); return (x, y) => [b.x + b.width * x, b.y + b.height * y]; };
  return { ctx, page, fr, seen, desk, diag, waitDiag, mapBox, label };
}
const tap = async (h, at, xs) => { for (const [x, y] of xs) { await h.page.mouse.click(...at(x, y)); await h.page.waitForTimeout(150); } };

// 1. Show a run: the site and findings in topic colours, a legend, rings, and a picture with a key and credits.
{
  const h = await host({ structured: { mode: "show", run_id: "x".repeat(22) }, label: "show" });
  check(await h.waitDiag(/host capabilities/), "show: the SDK's handshake with the SDK's host");
  check(await h.waitDiag(/map style loaded/), "show: the map loads with blob: workers allowed");
  check(await h.waitDiag(/map_layers: \{"kind":"run"/), "show: the run's layers come from Tobler through the host");
  await h.waitDiag(/map idle/);
  // Tiles can still be filling after the first idle: wait (up to 5 s) for the sources to hold features.
  for (let t = 0; t < 20 && !(await h.fr.evaluate(() => map.querySourceFeatures("evidence").length)); t++) await h.page.waitForTimeout(250);
  const drawn = await h.fr.evaluate(() => ({ ev: map.querySourceFeatures("evidence").length, site: map.querySourceFeatures("site").length, legend: [...document.getElementById("legend").children].map((e) => e.textContent), title: document.getElementById("title").textContent, colours: [...new Set(S.layers.evidence.map((f) => f.properties._c))] }));
  check(drawn.ev > 0 && drawn.site > 0, `show: site and findings on the map (${drawn.ev} findings)`);
  check(drawn.legend.includes("The site") && drawn.legend.length >= 2 && /Granary|wind/i.test(drawn.title), `show: a legend by topic and the run's title (${drawn.legend.join(" | ")})`);
  check(!drawn.colours.includes("#d1352a") && drawn.colours.length <= 8, `show: topic colours, red kept for the site (${drawn.colours})`);
  check(h.seen.sizes.length > 0 && h.seen.sizes.at(-1).height > 400, `show: the frame's size is sent (${JSON.stringify(h.seen.sizes.at(-1))})`);
  check(await h.fr.$eval("#after button", (b) => /report/i.test(b.textContent)).catch(() => false), "show: Open the report offered");
  const png = await h.fr.evaluate(() => picture().toDataURL("image/png"));
  writeFileSync(`${OUT}/picture-show.png`, Buffer.from(png.split(",")[1], "base64"));
  check(png.length > 20000, `show: a picture is made (${Math.round(png.length / 1024)} KB as base64)`);
  await h.fr.click("#bPic");
  await h.fr.click("#bCopy");
  check(await h.waitDiag(/s clipboard(: ok| failed)/), `show: Copy tried (${(await h.diag()).match(/s clipboard[^\n]*/)?.[0]})`);
  check(await h.fr.$eval("#bOpen", (b) => b.style.display === "none"), "show: Open hidden when the host can download");
  await h.fr.click("#bDown");
  check(await h.waitDiag(/download: ok/) && h.seen.downloads[0]?.mime === "image/png" && /\.png$/.test(h.seen.downloads[0]?.uri) && h.seen.downloads[0].bytes > 20000, `show: Download hands the host a PNG (${JSON.stringify(h.seen.downloads[0])})`);
  await h.fr.evaluate(() => openPicture());
  check(await h.page.waitForFunction(() => true).then(() => h.seen.links.includes("https://mcp.example/img/x.png")), "show: Open (the fallback) stores it and asks the host to open it");
  // The run's A3 map sheet: planned by Tobler in British National Grid, the basemap warped in the page, rasterised.
  await h.fr.click("#bSheetDown");
  check(await h.waitDiag(/s sheet: \{/, 60000) && h.seen.downloads.at(-1)?.bytes > 200000 && /-A3\.png$/.test(h.seen.downloads.at(-1)?.uri), `show: the A3 map sheet downloads (${JSON.stringify(h.seen.downloads.at(-1))}; ${(await h.diag()).match(/s sheet[^\n]*/)?.[0]})`);
  const sheetPng = await h.fr.evaluate(async () => (await sheetPicture()).canvas.toDataURL("image/png"));
  writeFileSync(`${OUT}/sheet.png`, Buffer.from(sheetPng.split(",")[1], "base64"));
  await h.fr.click("#bFull");
  await h.page.waitForTimeout(400);
  check(await h.fr.evaluate(() => S.mode === "fullscreen" && document.body.classList.contains("full")), "show: full screen asked of the host and laid out");
  await h.page.screenshot({ path: `${OUT}/show.png` });
  await h.ctx.close();
}

// 2. Draw with Terra Draw: an area (adjusted before use), a rectangle, a point with a buffer. Each becomes a place
// on the desk, measured there, and the model is told by name and size only.
{
  const h = await host({ structured: { mode: "draw", centre: { lat: 55.9776, lon: -3.6011 }, span_km: 3, label: "Linlithgow", start: "area" }, label: "draw" });
  check(await h.waitDiag(/terra draw: ready/), "draw: Terra Draw starts in the view");
  await h.page.waitForTimeout(600);
  const at = await h.mapBox();
  check(await h.fr.evaluate(() => !S.drawKind && /Pan and zoom to your site, then press Area/.test(document.getElementById("status").textContent)), "draw: no tool on at the start, so the map pans and zooms; Area suggested");
  await h.fr.click("#mArea");
  check(await h.fr.$eval("#mArea", (b) => b.getAttribute("aria-pressed") === "true"), "draw: Area on when pressed");
  await tap(h, at, [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7], [0.3, 0.3]]);
  await h.page.waitForTimeout(300);
  check(!(await h.fr.$eval("#bSave", (b) => b.disabled)), "draw: Use as site is ready once the area is closed");
  const before = await h.fr.evaluate(() => ({ ring: shape().geometry.coordinates[0], mode: draw.getMode(), sel: draw.getSnapshot().filter((f) => f.properties.selected).length }));
  // Adjust: drag the second corner outwards (select mode, as Terra Draw hands it over).
  await h.page.mouse.move(...at(0.7, 0.3)); await h.page.mouse.down(); await h.page.mouse.move(...at(0.8, 0.2), { steps: 8 }); await h.page.mouse.up();
  await h.page.waitForTimeout(300);
  const after = await h.fr.evaluate(() => shape().geometry.coordinates[0]);
  const moved = after.filter((p, i) => Math.abs(p[0] - before.ring[i][0]) + Math.abs(p[1] - before.ring[i][1]) > 1e-6).length;
  check(moved >= 1 && after.length === before.ring.length, `draw: a corner dragged before saving (adjust; ${before.mode}, ${before.sel} selected, ${moved} corners moved)`);
  await h.fr.fill("#sname", "Drawn field");
  await h.fr.click("#bSave");
  check(await h.waitDiag(/update-model-context: ok/), "draw: the host is told");
  const p0 = h.desk.places[0];
  check(p0?.origin.method === "drawn" && p0.feature.geometry.coordinates[0].length === 5, `draw: one drawn place, four corners (${h.desk.places.map((p) => p.name)})`);
  const told = JSON.stringify(h.seen.context[0] || {});
  check(/Drawn field/.test(told) && /ha|km²/.test(told) && !/\[-?\d+\.\d+,\s*-?\d+\.\d+\]/.test(told), "draw: the model is told the name and size, never the corners (invariant 3)");
  await h.fr.click("#after button");
  check(await h.waitDiag(/message: ok/) && /Drawn field/.test(h.seen.messages[0]?.content?.[0]?.text || ""), "draw: Ask Claude sends a message as the person");
  // Rectangle.
  await h.fr.click("#mRect");
  await tap(h, at, [[0.2, 0.6], [0.4, 0.8]]);
  await h.page.waitForTimeout(300);
  await h.fr.click("#bSave");
  check(await h.waitDiag(/saved: \{"name":"Linlithgow \(drawn\)"/) && h.desk.places[1]?.origin.shape === "rectangle", `rectangle: saved as a rectangle, named after where the map opened (${h.desk.places[1]?.name}, ${h.desk.places[1]?.origin.shape})`);
  // Point and buffer.
  await h.fr.click("#mPoint");
  await h.fr.fill("#radius", "800");
  await tap(h, at, [[0.5, 0.5]]);
  await h.page.waitForTimeout(300);
  check(await h.fr.evaluate(() => map.querySourceFeatures("sketch").length > 0 || OV.data.sketch.length > 0), "point: the buffer is previewed");
  await h.fr.click("#bSave");
  // Earlier sites on the desk are hidden on a drawing map, with a toggle (display only: nothing deleted).
  const old = await h.fr.evaluate(() => ({ shown: OV.data.places.length, saved: S.saved.length, button: !!document.getElementById("bOld") }));
  check(old.shown === old.saved && !old.button, `draw: only this map's new sites shown; no toggle while the desk had none at the start (${JSON.stringify(old)})`);
  check(await h.waitDiag(/saved: \{"name":"Linlithgow \(drawn\) \(2\)"/) && h.desk.places[2]?.origin.radius_m === 800, `point: an 800 m buffer (${h.desk.places[2]?.name}, ${JSON.stringify(h.desk.places[2]?.origin)})`);
  // Corners with Finish area (no need to hit the first corner).
  await h.fr.click("#mArea");
  check(await h.fr.$eval("#bFinish", (b) => b.style.display === "none"), "corners: no Finish before three corners");
  await tap(h, at, [[0.55, 0.55], [0.75, 0.55], [0.75, 0.75]]);
  await h.page.mouse.move(...at(0.6, 0.8));
  await h.page.waitForTimeout(200);
  check(await h.fr.$eval("#bFinish", (b) => b.style.display !== "none"), "corners: Finish area shows at three corners");
  await h.fr.click("#bFinish");
  await h.page.waitForTimeout(300);
  check(!(await h.fr.$eval("#bSave", (b) => b.disabled)) && await h.fr.evaluate(() => shape()?.geometry.coordinates[0].length === 4), "corners: Finish area closes a three-corner area");
  await h.page.screenshot({ path: `${OUT}/draw.png` });
  await h.ctx.close();
}

// 2b. A phone: Draw area is freehand (drag round the site, lift to close); a loop that crosses itself is refused at once.
{
  const h = await host({ structured: { mode: "draw", centre: { lat: 55.9776, lon: -3.6011 }, span_km: 3, label: "Oracle", start: "area" }, label: "freehand", phone: true });
  check(await h.waitDiag(/terra draw: ready/), "freehand: the drawing map is up on a phone");
  await h.page.waitForTimeout(500);
  check(await h.fr.evaluate(() => !S.drawKind && S.mode === "inline"), "freehand: a phone starts with no tool on, inline");
  await h.fr.click("#mArea");
  await h.page.waitForTimeout(300);
  check(await h.fr.evaluate(() => S.drawKind === "freehand"), "freehand: Area on a phone is freehand");
  check(await h.fr.evaluate(() => S.mode === "fullscreen" && S.autoFull), "freehand: drawing on a phone asks for full screen (no chat to scroll under the finger)");
  const at = await h.mapBox();
  const drag = async (pts) => { await h.page.mouse.move(...at(...pts[0])); await h.page.mouse.down(); for (const p of pts.slice(1)) await h.page.mouse.move(...at(...p), { steps: 6 }); await h.page.mouse.up(); await h.page.waitForTimeout(400); };
  const circle = Array.from({ length: 25 }, (_, i) => [0.5 + 0.25 * Math.cos(i * Math.PI / 12), 0.5 + 0.25 * Math.sin(i * Math.PI / 12)]);
  await drag(circle);
  const f = await h.fr.evaluate(() => shape()?.geometry);
  await h.page.screenshot({ path: `${OUT}/freehand-drawn.png` });
  // When the drag made no outline, say what the view saw (the nightly keeps no pictures from this check).
  if (f?.type !== "Polygon") console.log(`     freehand details: ${JSON.stringify(await h.fr.evaluate(() => ({ drawKind: S.drawKind, mode: S.mode, autoFull: S.autoFull, win: [innerWidth, innerHeight], map: (({ x, y, width, height }) => [x, y, width, height])(document.getElementById("map").getBoundingClientRect()), touch: navigator.maxTouchPoints })))}; frame ${JSON.stringify(await (await h.page.$("#v")).boundingBox())}\n     ${(await h.diag()).split("\n").slice(-14).join("\n     ")}`);
  check(f?.type === "Polygon" && f.coordinates[0].length > 10 && !(await h.fr.$eval("#bSave", (b) => b.disabled)), `freehand: one drag makes a closed outline (${f?.coordinates?.[0]?.length} points)`);
  await h.fr.click("#bSave");
  check(await h.waitDiag(/saved: \{"name":"Oracle \(drawn\)"/) && h.desk.places[0]?.origin.shape === "freehand", `freehand: saved as freehand, named after the place (${h.desk.places[0]?.name})`);
  await h.page.waitForTimeout(300);
  check(await h.fr.evaluate(() => S.mode === "inline"), "freehand: back inline once the site is used");
  await h.fr.click("#mArea");
  // Not symmetric: two strokes crossing exactly on a vertex only touch, which the test (as the server's) lets through.
  await drag([[0.2, 0.2], [0.8, 0.73], [0.8, 0.2], [0.2, 0.81], [0.23, 0.26]]);
  const fx = await h.fr.evaluate(() => ({ shape: !!shape(), status: document.getElementById("status").textContent }));
  check(!fx.shape && /crossed over itself/.test(fx.status), `freehand: a figure of eight is refused in words (${JSON.stringify(fx)})`);
  await h.fr.click("#bAlt");
  check(await h.fr.evaluate(() => S.drawKind === "polygon"), "freehand: corners instead, on request");
  await h.page.screenshot({ path: `${OUT}/freehand.png` });
  await h.ctx.close();
}

// 2c. A drawing map over a desk that already holds sites: they're hidden until asked for.
{
  const h = await host({ structured: { mode: "draw", centre: { lat: 55.9776, lon: -3.6011 }, span_km: 3, label: "Linlithgow", start: "area" }, label: "oldsites" });
  h.desk.places.length = 0;
  await engine.call("save_drawn_site", { point: [-3.6011, 55.9776], radius_m: 300, name: "Earlier site" }, h.desk);
  await h.page.evaluate(() => {}); // the desk is read when the map asks for its layers
  check(await h.waitDiag(/map_layers: \{"kind":"places"/), "old sites: the desk's layers arrive");
  await h.page.waitForTimeout(300);
  let v = await h.fr.evaluate(() => ({ shown: OV.data.places.length, button: document.getElementById("bOld")?.textContent }));
  check(v.shown === 0 && /Show my other sites \(1\)/.test(v.button || ""), `old sites: hidden on a drawing map, with a toggle (${JSON.stringify(v)})`);
  const why = await h.fr.evaluate(() => document.getElementById("oldWhy")?.textContent || "");
  check(/any chat: the newest 50, each kept 90 days/.test(why), `old sites: one line says what they are (${why})`);
  await h.page.screenshot({ path: `${OUT}/old-sites.png` });
  await h.fr.click("#bOld");
  v = await h.fr.evaluate(() => ({ shown: OV.data.places.length, button: document.getElementById("bOld")?.textContent }));
  check(v.shown === 1 && /Hide/.test(v.button), `old sites: shown on request (${JSON.stringify(v)})`);
  await h.ctx.close();
}

// 3. A file dropped on the map: read and placed by Tobler (site_from_file), never by the page or the model.
{
  const h = await host({ structured: { mode: "draw", centre: { lat: 55.97, lon: -3.6 }, span_km: 3, start: "area" }, label: "file" });
  check(await h.waitDiag(/terra draw: ready/), "file: the drawing map is up");
  const dt = await h.fr.evaluateHandle((txt) => { const d = new DataTransfer(); d.items.add(new File([txt], "redline.geojson", { type: "application/geo+json" })); return d; }, BNG_SQUARE);
  await h.fr.dispatchEvent("#map", "dragenter", { dataTransfer: dt });
  check(await h.fr.$eval("#drop", (d) => d.classList.contains("show")), "file: the drop target shows");
  await h.fr.dispatchEvent("#map", "drop", { dataTransfer: dt });
  check(await h.waitDiag(/update-model-context: ok/), "file: Tobler made the site and the host is told");
  const fp = h.desk.places[0];
  check(fp?.origin.method === "file" && fp.feature && Math.abs(require_area(fp) - 0.04) < 0.003, `file: placed from British National Grid and measured by Tobler (${fp && require_area(fp).toFixed(4)} km²)`);
  check(h.seen.calls.includes("site_from_file"), "file: through site_from_file");
  const told = JSON.stringify(h.seen.context[0] || {});
  check(/redline/.test(told) && !/300000|677000|\[-?\d+\.\d+,\s*-?\d+\.\d+\]/.test(told), "file: the model hears the name and size, never the file's coordinates");
  await h.page.screenshot({ path: `${OUT}/file.png` });
  await h.ctx.close();
}
function require_area(p) { const R = 6371008.8, r = p.feature.geometry.coordinates[0]; let a = 0; for (let i = 0; i < r.length - 1; i++) { const [x1, y1] = r[i], [x2, y2] = r[i + 1]; a += (x2 - x1) * Math.PI / 180 * (2 + Math.sin(y1 * Math.PI / 180) + Math.sin(y2 * Math.PI / 180)); } return Math.abs(a * R * R / 2) / 1e6; }

// 4. A phone-sized frame: short labels, big targets, and nothing wider than the frame.
{
  const h = await host({ structured: { mode: "show", run_id: "x".repeat(22) }, label: "phone", phone: true });
  check(await h.waitDiag(/map_layers: \{"kind":"run"/), "phone: the run's layers arrive");
  await h.page.waitForTimeout(600);
  const m = await h.fr.evaluate(() => ({ narrow: document.body.classList.contains("narrow"), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, minBtn: Math.min(...[...document.querySelectorAll("#bar button")].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().height)), mapH: document.getElementById("map").clientHeight }));
  check(m.narrow && m.sw <= m.cw + 1 && m.minBtn >= 40 && m.mapH >= 300, `phone: laid out for a phone (${JSON.stringify(m)})`);
  await h.page.screenshot({ path: `${OUT}/phone.png` });
  await h.ctx.close();
}

// 5. A host whose CSP leaves out worker-src: shapes go on the overlay, and drawing still makes a site.
{
  const h = await host({ structured: { mode: "show", run_id: "x".repeat(22) }, strict: true, label: "strict" });
  check(await h.waitDiag(/blob workers: blocked/), "strict CSP: the probe sees workers blocked");
  check(await h.waitDiag(/map_layers: \{"kind":"run"/), "strict CSP: the layers still arrive");
  await h.page.waitForTimeout(500);
  const ov = await h.fr.evaluate(() => ({ canvas: !!document.getElementById("ov"), ev: OV.data.evidence.length, inked: (() => { const c = document.getElementById("ov"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })() }));
  check(ov.canvas && ov.ev > 0 && ov.inked > 500, `strict CSP: findings painted on the overlay (${ov.inked} px)`);
  await h.fr.click("#mPoint");
  const at = await h.mapBox();
  await tap(h, at, [[0.5, 0.5]]);
  await h.page.waitForTimeout(300);
  await h.fr.click("#bSave");
  check(await h.waitDiag(/saved: \{"name"/) && h.desk.places.length === 1, "strict CSP: a point and buffer still saves");
  await h.page.screenshot({ path: `${OUT}/strict.png` });
  await h.ctx.close();
}

// 6. A host with no download, link or message capability: the page falls back without errors.
{
  const h = await host({ structured: { mode: "show", run_id: "x".repeat(22) }, label: "bare", caps: { serverTools: {} } });
  check(await h.waitDiag(/map_layers: \{"kind":"run"/), "bare host: the map still shows");
  const b = await h.fr.evaluate(() => ({ down: document.getElementById("bDown").style.display, open: document.getElementById("bOpen").style.display, after: document.getElementById("after").classList.contains("show") }));
  check(b.down === "none" && b.open !== "none" && !b.after, `bare host: Open instead of Download, no report button (${JSON.stringify(b)})`);
  await h.ctx.close();
}
await browser.close();
console.log(failures ? `${failures} failed` : "browser-mcp-map passed", `(pictures and screenshots in ${OUT})`);
process.exit(failures ? 1 : 0);
