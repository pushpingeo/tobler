// The MCP map view (spike, 5 Dec 2026) in a stand-in host: the page in a sandboxed frame, a host that speaks the MCP
// Apps handshake, and Tobler's real engine behind the page's tool calls (offline: no model, no network). The basemap
// is a blank stand-in style (this workspace can't reach OpenFreeMap). Proves the page, not what a real host allows:
// that is what the spike is for.
//   node scripts/browser-mcp-map.mjs [chrome path]    (needs the private skills at worker/private)
// Two CSPs are tried, to know before a real host whether MapLibre needs blob: workers: CSP=strict leaves worker-src out.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createEngine } from "../mcp/engine.mjs";
import { withManifest } from "./private-skills.mjs";
import { mapHtml } from "../mcp/apps.mjs";
import { shareCode } from "../js/share.js";

const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const OUT = "/tmp/browser-mcp-map"; mkdirSync(OUT, { recursive: true });
const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8"))));
const engine = createEngine({ readCore, callClaude: async () => { throw new Error("no model here"); }, atlas: async () => { throw new Error("offline"); }, epsg: async () => { throw new Error("offline"); }, fetchFn: async () => { throw new Error("offline"); } });
const run = await shareCode(JSON.parse(readFileSync("test/fixtures/runs/granary-wind-farm.json", "utf8")));

const page0 = mapHtml(readFileSync("mcp/app/map.html", "utf8"), { js: readFileSync("js/vendor/maplibre-gl.js", "utf8"), css: readFileSync("js/vendor/maplibre-gl.css", "utf8") });
const csp = (strict) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://tiles.openfreemap.org; img-src https://tiles.openfreemap.org data: blob:; font-src https://tiles.openfreemap.org;${strict ? "" : " worker-src blob:;"}">`;
const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef0ea" } }] };

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures++; };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function host({ structured, strict = false, label, deaf = 0 }) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://host.example" });
  await ctx.route("https://tiles.openfreemap.org/**", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(BLANK) }));
  const html = page0.replace("<head>", `<head>${csp(strict)}`);
  await ctx.route("https://host.example/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><body style="margin:0"><iframe id="v" sandbox="allow-scripts allow-same-origin" allow="clipboard-write" style="width:880px;height:740px;border:0"></iframe></body>` }));
  await ctx.route("https://view.example/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
  const page = await ctx.newPage();
  const seen = { context: [], messages: [], links: [], calls: [], sizes: [], early: [], downloads: [] };
  const desk = { places: [] };
  await page.exposeFunction("toolCall", async (name, args) => {
    seen.calls.push(name);
    try {
      if (name === "map_layers") return { content: [], structuredContent: (await engine.call("map_layers", args, desk, { code: args.run_id ? run.code : null })).result };
      if (name === "save_drawn_site") return { content: [], structuredContent: (await engine.call("save_drawn_site", args, desk)).result };
      if (name === "store_picture") return { content: [], structuredContent: { url: "https://mcp.example/img/x.png" } };
      if (name === "spike_report") return { content: [], structuredContent: { noted: 1 } };
      return { isError: true, content: [{ type: "text", text: `unknown ${name}` }] };
    } catch (e) { return { isError: true, content: [{ type: "text", text: e.message }] }; }
  });
  await page.exposeFunction("hostSaw", (kind, v) => { seen[kind].push(v); });
  await page.goto("https://host.example/");
  await page.evaluate(({ structured, deaf }) => {
    const f = document.getElementById("v");
    // A bridge that starts listening late (claude.ai, 5 Dec): everything the page sends in its first moments is lost.
    const born = Date.now();
    const post = (m) => f.contentWindow.postMessage(m, "*");
    window.addEventListener("message", async (ev) => {
      const m = ev.data; if (!m || m.jsonrpc !== "2.0" || !m.method) return;
      if (Date.now() - born < deaf) return;
      if (m.method === "tools/call" && !window.__initialized) { await window.hostSaw("early", m.params.name); }
      if (m.method === "ui/notifications/initialized") window.__initialized = true;
      const reply = (result) => post({ jsonrpc: "2.0", id: m.id, result });
      // Strict as the SDK's schema: appInfo, appCapabilities and protocolVersion, or the handshake is refused.
      if (m.method === "ui/initialize" && !(m.params?.appInfo?.name && m.params?.appCapabilities && m.params?.protocolVersion)) post({ jsonrpc: "2.0", id: m.id, error: { code: -32602, message: "Invalid params" } });
      else if (m.method === "ui/notifications/size-changed") await window.hostSaw("sizes", m.params);
      else if (m.method === "ui/initialize") reply({ protocolVersion: "2026-01-26", hostInfo: { name: "stand-in", version: "0" }, hostCapabilities: { serverTools: {}, openLinks: {}, downloadFile: {}, message: { text: {} }, updateModelContext: { text: {} }, sandbox: { permissions: { clipboardWrite: {} } } }, hostContext: { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], theme: "light", containerDimensions: { maxHeight: 900 } } });
      else if (m.method === "ui/notifications/initialized") { post({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: {} } }); post({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [{ type: "text", text: "x" }], structuredContent: structured } }); }
      else if (m.method === "tools/call") reply(await window.toolCall(m.params.name, m.params.arguments));
      else if (m.method === "ui/update-model-context") { await window.hostSaw("context", m.params); reply({}); }
      // As claude.ai's schema (5 Dec): content is a list of blocks.
      else if (m.method === "ui/message" && !Array.isArray(m.params?.content)) post({ jsonrpc: "2.0", id: m.id, error: { code: -32602, message: "Invalid params for ui/message: content: expected array" } });
      else if (m.method === "ui/message") { await window.hostSaw("messages", m.params); reply({}); }
      else if (m.method === "ui/download-file") { const c = m.params?.contents?.[0]?.resource; await window.hostSaw("downloads", { uri: c?.uri, mime: c?.mimeType, bytes: (c?.blob || "").length }); reply({}); }
      else if (m.method === "ui/open-link") { await window.hostSaw("links", m.params.url); reply({}); }
      else if (m.method === "ui/request-display-mode") reply({ mode: m.params.mode });
      else if (m.id != null) reply({});
    });
    f.src = "https://view.example/";
  }, { structured, deaf });
  const frame = () => page.frames().find((x) => x.url() === "https://view.example/");
  for (let i = 0; i < 50 && !frame(); i++) await page.waitForTimeout(100);
  const fr = frame();
  const diag = async () => fr.evaluate(() => document.getElementById("diag").textContent);
  const waitDiag = async (re, ms = 20000) => { for (let t = 0; t < ms; t += 250) { if (re.test(await diag())) return true; await page.waitForTimeout(250); } return false; };
  return { ctx, page, fr, seen, desk, diag, waitDiag, label };
}

// 1. Show a run: the site and its findings drawn, a legend, and a picture with a key and credits.
{
  const h = await host({ structured: { mode: "show", run_id: "x".repeat(22) }, label: "show", deaf: 2500 });
  check(await h.waitDiag(/handshake answered: attempt [2-9]/), `show: a late bridge is reached by asking again (${(await h.diag()).match(/handshake answered[^\n]*/)?.[0]})`);
  check(await h.waitDiag(/map loaded/), "show: the map loads with blob: workers allowed");
  check(await h.waitDiag(/map_layers: \{"kind":"run"/), "show: the run's layers come from Tobler through the host");
  await h.waitDiag(/map idle/);
  const drawn = await h.fr.evaluate(() => ({ ev: map.querySourceFeatures("evidence").length, site: map.querySourceFeatures("site").length, legend: document.getElementById("legend").children.length, title: document.getElementById("title").textContent }));
  check(drawn.ev > 0 && drawn.site > 0, `show: site and findings on the map (${JSON.stringify(drawn)})`);
  check(drawn.legend >= 2 && /Granary|wind/i.test(drawn.title), "show: a legend and the run's title");
  const last = h.seen.sizes.at(-1);
  check(!h.seen.early.length, `show: no tool call before the handshake (${h.seen.early})`);
  check(last && last.height > 450 && last.width > 0, `show: the frame's size is sent after the handshake (${JSON.stringify(last)})`);
  const png = await h.fr.evaluate(() => picture().toDataURL("image/png"));
  writeFileSync(`${OUT}/picture-show.png`, Buffer.from(png.split(",")[1], "base64"));
  check(png.length > 20000, `show: a picture is made (${Math.round(png.length / 1024)} KB as base64)`);
  await h.fr.click("#bCopy");
  check(await h.waitDiag(/s clipboard(: ok| failed)/), `show: Copy picture tried (${(await h.diag()).match(/s clipboard[^\n]*/)?.[0]})`);
  check(await h.fr.$eval("#bOpen", (b) => b.style.display === "none"), "show: Open picture hidden when the host can download");
  await h.fr.click("#bDown");
  check(await h.waitDiag(/download: ok/) && h.seen.downloads[0]?.mime === "image/png" && /\.png$/.test(h.seen.downloads[0]?.uri) && h.seen.downloads[0].bytes > 20000, `show: Download picture hands the host a PNG (${JSON.stringify(h.seen.downloads[0])})`);
  await h.fr.evaluate(() => openPicture());
  check(await h.waitDiag(/open-link: ok/) && h.seen.links[0] === "https://mcp.example/img/x.png", "show: Open picture (the fallback) stores it and asks the host to open it");
  await h.page.screenshot({ path: `${OUT}/show.png` });
  await h.ctx.close();
}

// 2. Draw an area, then a point with a buffer: each becomes a place on the desk, and the model is told by name only.
{
  const h = await host({ structured: { mode: "draw", centre: { lat: 55.9776, lon: -3.6011 }, span_km: 3, label: "Linlithgow", start: "area" }, label: "draw" });
  check(await h.waitDiag(/map loaded/), "draw: the map loads");
  await h.page.waitForTimeout(800);
  const box = await (await h.fr.$("#map")).boundingBox();
  const at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
  for (const [x, y] of [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7]]) { await h.page.mouse.click(...at(x, y)); await h.page.waitForTimeout(120); }
  await h.page.mouse.dblclick(...at(0.3, 0.7));
  await h.page.waitForTimeout(300);
  check(!(await h.fr.$eval("#bSave", (b) => b.disabled)), "draw: Use as site is ready once the area is closed");
  await h.fr.fill("#sname", "Drawn field");
  await h.fr.click("#bSave");
  check(await h.waitDiag(/update-model-context: ok/), "draw: the host is told");
  check(h.desk.places.length === 1 && h.desk.places[0].origin.method === "drawn" && h.desk.places[0].feature.geometry.coordinates[0].length === 5, `draw: one drawn place, four corners (${h.desk.places.map((p) => p.name)})`);
  const told = JSON.stringify(h.seen.context[0] || {});
  check(/Drawn field/.test(told) && !/\[-?\d+\.\d+,\s*-?\d+\.\d+\]/.test(told), "draw: the model is told the name and size, never the corners (invariant 3)");
  await h.fr.click("#bAsk");
  check(await h.waitDiag(/ui\/message: ok/) && /Drawn field/.test(h.seen.messages[0]?.content?.[0]?.text || ""), "draw: Ask Claude sends a message as the person");
  // Point and buffer.
  await h.fr.click("#mPoint");
  await h.fr.fill("#radius", "800");
  await h.page.mouse.click(...at(0.5, 0.5));
  await h.page.waitForTimeout(200);
  await h.fr.click("#bSave");
  check(await h.waitDiag(/saved: \{"name":"Area 2"/), "point: saved with the default name");
  const a = h.desk.places[1];
  check(a?.origin.radius_m === 800, `point: an 800 m buffer (${JSON.stringify(a?.origin)})`);
  await h.page.screenshot({ path: `${OUT}/draw.png` });
  const png = await h.fr.evaluate(() => picture().toDataURL("image/png"));
  writeFileSync(`${OUT}/picture-draw.png`, Buffer.from(png.split(",")[1], "base64"));
  await h.ctx.close();
}

// 3. A host whose CSP leaves out worker-src: MapLibre can't parse data, so Tobler's shapes go on the 2D overlay, and
// drawing still makes a site. (A real host's CSP is the spike's question.)
{
  const h = await host({ structured: { mode: "show", run_id: "x".repeat(22) }, strict: true, label: "strict" });
  check(await h.waitDiag(/blob workers: blocked/), "strict CSP: the probe sees workers blocked");
  check(await h.waitDiag(/map_layers: \{"kind":"run"/), "strict CSP: the layers still arrive");
  await h.page.waitForTimeout(500);
  const ov = await h.fr.evaluate(() => ({ canvas: !!document.getElementById("ov"), ev: OV.data.evidence.length, inked: (() => { const c = document.getElementById("ov"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })() }));
  check(ov.canvas && ov.ev > 0 && ov.inked > 500, `strict CSP: findings painted on the overlay (${JSON.stringify(ov)})`);
  const png = await h.fr.evaluate(() => picture().toDataURL("image/png"));
  writeFileSync(`${OUT}/picture-strict.png`, Buffer.from(png.split(",")[1], "base64"));
  await h.fr.click("#mPoint");
  const box = await (await h.fr.$("#map")).boundingBox();
  await h.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await h.page.waitForTimeout(200);
  await h.fr.click("#bSave");
  check(await h.waitDiag(/saved: \{"name"/) && h.desk.places.length === 1, "strict CSP: a point and buffer still saves");
  await h.page.screenshot({ path: `${OUT}/strict.png` });
  await h.ctx.close();
}
await browser.close();
console.log(failures ? `${failures} failed` : "browser-mcp-map passed", `(pictures and screenshots in ${OUT})`);
process.exit(failures ? 1 : 0);
