// Places a figure in real Chrome, inside the workspace page, for scoring and timing (V1, step 3, 24 Dec 2026): pdf.js draws
// the page, js/figureworker.js does the fit, Tobler's real copy of OpenStreetMap is read. One JSON line in, one out, as
// tobler-skills eval/figures/runner/jsfit.mjs; run.py --fit=chrome drives it. The figures are private and passed by path.
//   node --import ./scripts/route-local.mjs scripts/figure-chrome.mjs [phone] [--slow=4] [--webkit]
// phone: a phone's window and touch. --slow: Chrome's processor throttle (it says nothing about a phone's memory).
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { chromium, webkit } from "playwright-core";
const say = process.stdout.write.bind(process.stdout);
console.log = console.error;
process.env.TOBLER_PINS_AS_IS = "1";
const phone = process.argv.includes("phone"), slow = Number(process.argv.find((a) => a.startsWith("--slow="))?.slice(7) || 1), safari = process.argv.includes("--webkit");
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await (safari ? webkit : chromium).launch({ ...(safari ? {} : { executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), ...(proxy ? { proxy: { server: proxy, bypass: "localhost" } } : {}) });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 820 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/figure-input", (r) => r.fulfill({ status: 200, body: file, contentType: "application/octet-stream" }));
await page.goto("http://localhost:8000/");
await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 90000 });
if (slow > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: slow });
let file = null;
await page.evaluate(async () => {
  const P = await import("./js/figureplace.js"), F = await import("./js/figurefit.js"), R = await import("./js/figureread.js"), { createEpsgTools } = await import("./js/epsgtools.js"), { pinnedOsm } = await import("./js/pins.js");
  const get = async (u) => (await fetch(u)).json(), how = { grids: await get("catalogue/grids.json"), geodesy: createEpsgTools({ epsg: null, transformationChoice: () => "choose" }, () => null).fileGeodesy }, pins = pinnedOsm({ pins: await get("catalogue/pins.json") });
  let record, grid, code;
  window.__fig = {
    async place(m) {
      const t0 = performance.now(), bytes = await (await fetch("figure-input")).arrayBuffer(), t1 = performance.now();
      let drawn;
      if (m.pdf) { const { doc, close } = await P.openPdf(bytes); drawn = await P.drawPage(doc, m.page + 1); await close(); if (drawn.why) return { record: { refused: drawn.why, evidence: {}, took_ms: {} }, grid: null, dpi: null, size: [1, 1], ms: { all: performance.now() - t1 }, isolated: crossOriginIsolated }; } else drawn = await P.drawPicture(new Blob([bytes]));
      const t2 = performance.now(), size = [drawn.im.w, drawn.im.h], steps = [];
      // how long the page itself is ever held up while the worker works
      let held = 0, last = performance.now();
      const tick = setInterval(() => { const n = performance.now(); held = Math.max(held, n - last - 50); last = n; }, 50);
      const w = P.startFigure();
      code = m.code || null; grid = null;
      record = await w.place({ im: drawn.im, printed: { ...m.printed, dpi: drawn.dpi }, start: m.start, near: m.near, market: m.market, pins, kinds: m.kinds }, (p) => steps.push(p.step));
      const t3 = performance.now();
      if (record.fit && code) grid = await w.grid(await P.gridFromFit(record, code, how), m.step || 1000);
      clearInterval(tick); w.stop();
      return { record, grid, dpi: drawn.dpi ?? null, size, steps: [...new Set(steps)], ms: { draw: t2 - t1, worker: t3 - t2, grid: performance.now() - t3, all: performance.now() - t1, page_held: held }, isolated: crossOriginIsolated };
    },
    // points on the given picture (before straightening)
    lonlat: (m) => F.lonLatOf(record, F.turned(record, m.pts)),
    gridLonlat: async (m) => (await P.gridToWgs84(F.turned(record, m.pts).map((p) => R.toGrid(grid.sim, p)), code, how)).lonlat,
    settle: (m) => P.settle(record, { pts: F.turned(record, m.pts), grid, code, scale: m.scale, ...how }),
    async drawn(m) { const t = performance.now(), { doc, close } = await P.openPdf(await (await fetch("figure-input")).arrayBuffer()), d = await P.drawPage(doc, m.page + 1); await close(); return { why: d.why || null, ms: Math.round(performance.now() - t) }; },
    async picture() { const bytes = await (await fetch("figure-input")).arrayBuffer(), { doc } = await P.openPdf(bytes), { im } = await P.drawPage(doc, 1), c = document.createElement("canvas"); c.width = im.w; c.height = im.h; c.getContext("2d").putImageData(new ImageData(im.d, im.w), 0, 0); return c.toDataURL("image/jpeg", 0.8); },
  };
});
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  if (m.file) file = readFileSync(m.file);
  try { say(`${JSON.stringify({ ok: await page.evaluate((x) => window.__fig[x.do](x), m), ...(errors.length ? { errors: errors.splice(0) } : {}) })}\n`); } catch (e) { say(`${JSON.stringify({ error: e.stack || String(e) })}\n`); }
}
await browser.close();
