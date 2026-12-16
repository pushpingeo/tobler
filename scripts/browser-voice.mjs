// The briefing's voice in a real browser: the model downloaded with progress and checked against its manifest, voiced
// in a worker, kept in the browser, timed from the clips, played through Web Audio, waited for when it's behind, asked
// for first on a phone, and refused when a file doesn't match its checksum.
//
// data.asktobler.com can't be reached from here, so its voice folder is served from a local stand-in: the same
// Kokoro-82M weights in kokoro-onnx's 8-bit export (its input is named "tokens", not "input_ids"; js/kokoro.js reads
// both), the two voices, and a manifest made the way the atlas makes it. Build it once:
//   see the comment at the end of this file, or pass a folder that holds onnx/, voices/, config.json, manifest.json.
// What this proves: the page and the plumbing. It can't prove how the voice sounds; that's the samples Action
// (scripts/voice-samples.mjs) and Rob's ear.
// Run: node --import ./scripts/route-local.mjs scripts/browser-voice.mjs [stand-in folder] [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { encodeRun, slimRun } from "../js/share.js";

const STANDIN = process.argv.find((a, i) => i >= 2 && !a.endsWith("chrome")) || "/tmp/voice-standin";
const CHROME = process.argv.find((a, i) => i >= 2 && a.endsWith("chrome")) || "/usr/bin/google-chrome";
if (!existsSync(`${STANDIN}/manifest.json`)) { console.log(`SKIP: no voice stand-in at ${STANDIN} (see the top of this file)`); process.exit(2); }
const ROOT = new URL("..", import.meta.url).pathname;
const OUT = "/tmp/tobler-voice"; mkdirSync(OUT, { recursive: true });
const BASE = "https://data.asktobler.com/voice/kokoro-82m-v1.0/";
// The stand-in is served over plain HTTP from this script (a 92 MB file is too big to hand to the browser through a
// route), and each context's js/config.js points voiceBase at it. /tampered/ serves the same files with one byte of
// tokenizer.json changed. The page code is otherwise exactly what ships.
const PORT = 8123, served = [];
const server = createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`), tampered = u.pathname.startsWith("/tampered/");
  const path = u.pathname.replace(/^\/(tampered|good)\//, "");
  served.push(path);
  const head = { "access-control-allow-origin": "*", "content-type": path.endsWith(".json") ? "application/json" : "application/octet-stream" };
  if (!existsSync(`${STANDIN}/${path}`)) { res.writeHead(404, head); return res.end(); }
  let body = readFileSync(`${STANDIN}/${path}`);
  if (tampered && path === "tokenizer.json") { body = Buffer.from(body); body[body.length - 2] ^= 0xff; }
  res.writeHead(200, { ...head, "content-length": body.length }); res.end(body);
});
await new Promise((ok) => server.listen(PORT, ok));
const configJs = (base) => readFileSync(`${ROOT}js/config.js`, "utf8").replace(/voiceBase: [`"][^`"]*[`"]/, `voiceBase: "${base}"`);
const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }] };
const SLUG = "bloco-6";
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const putProject = (page, project) => page.evaluate((p) => new Promise((res, rej) => { const rq = indexedDB.open("tobler", 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore("projects", { keyPath: "id" });
  rq.onsuccess = () => { const t = rq.result.transaction("projects", "readwrite"); t.objectStore("projects").put(p); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); };
  rq.onerror = () => rej(rq.error); }), project);

const record = JSON.parse(readFileSync(`${ROOT}test/fixtures/runs/${SLUG}.json`, "utf8"));
const code = await encodeRun(slimRun(record));
const pid = `p-fixture-${SLUG}`;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests"] });

// A context with the voice folder served from the stand-in; `tamper` changes one file's bytes.
async function context({ phone = false, tamper = null, auto = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1400, height: 900 } });
  served.length = 0;
  const asked = served, errors = [];
  await ctx.route(/^https:\/\//, (route) => {
    const u = route.request().url();
    if (u === "https://tiles.openfreemap.org/styles/positron") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(BLANK) });
    // The report looks up attributions through tobler-api; here it's simply unavailable, as when the Worker is down.
    if (u.startsWith("https://tobler-api.robdunfey.workers.dev/")) return route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "" });
    errors.push(`asked outside: ${u}`); return route.abort();
  });
  await ctx.route(/\/js\/config\.js/, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: configJs(`http://localhost:${PORT}/${tamper ? "tampered" : "good"}/`) }));
  // The voice is by choice since 4 Dec (CONFIG.voiceByChoice); `auto` tests the 3 Dec path, still behind the switch.
  if (auto) await ctx.addInitScript(() => { try { localStorage.setItem("tobler.voice-auto", "1"); } catch { /* opaque origin */ } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("crash", () => console.log("page crashed"));
  page.on("console", (m) => { if (process.env.VERBOSE) console.log("console:", m.type(), m.text()); });
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto("http://localhost:8000/report.html");
  // Isolated by tobler-web's headers (route-local applies web/_headers), with no reload since 5 Dec.
  await page.waitForFunction(() => window.__report && window.__report.ready, null, { timeout: 60000 });
  await putProject(page, { id: pid, name: SLUG, places: [], runs: [record] });
  return { ctx, page, asked, errors };
}
const videoUrl = `http://localhost:8000/video.html?u=metric&p=${pid}#${code}`;
const state = (page) => page.evaluate(() => ({ text: document.getElementById("voice-state")?.textContent || "", v: window.__video?.voice ? { clips: window.__video.voice.clips(), sentences: window.__video.voice.sentences(), holding: window.__video.voice.holding(), failed: window.__video.voice.failed(), status: window.__video.voice.status(), timed: window.__video.voice.timed } : null, t: window.__video?.time?.(), total: window.__video?.total, error: window.__video?.error }));

// 1. With the voice switched to automatic (the 3 Dec path), a desktop report voices the briefing ahead; the briefing
// then plays at once, timed from its clips.
{
  const { ctx, page, asked, errors } = await context({ auto: true });
  const t0 = Date.now();
  await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}#${code}`);
  await page.waitForFunction(() => window.__report?.ready, null, { timeout: 120000 });
  let notes = new Set();
  for (let i = 0; i < 600; i++) {
    const n = await page.evaluate(() => ({ note: document.querySelector('#views [data-view="briefing"] .voice-note')?.textContent || "", done: window.__report.voice, err: window.__report.voiceError }));
    if (n.note) notes.add(n.note);
    if (process.env.VERBOSE && i % 10 === 0) console.log(i, n.note);
    if (n.done || n.err) { check(!!n.done, `report: the briefing was voiced ahead (${n.err || `${n.done.sentences} sentences in ${Math.round((Date.now() - t0) / 1000)} s; ${n.done.status.speed?.toFixed(2)}× real time to voice`})`); break; }
    await page.waitForTimeout(1000);
  }
  check([...notes].some((x) => /^voice \d+%$/.test(x)) && notes.has("voice ready"), `report: the Briefing tab shows the voice's progress (${[...notes].slice(0, 3).join(", ")} … ${[...notes].at(-1)})`);
  // Since 16 Dec the worker checks each file against js/voicefiles.js, which the page sends, so it never reads the
  // folder's manifest.json (the "is it there" probe on the by-choice path still may).
  check(asked.includes("onnx/model_quantized.onnx") && asked.includes("voices/bf_lily.bin") && asked.includes("voices/bm_daniel.bin"), `report: the model, config and voices came from the voice folder only (${[...new Set(asked)].join(", ")})`);

  await page.click('#views [data-view="briefing"]');
  await page.waitForURL(/video\.html/);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  const s = await state(page);
  check(!s.error && s.v.clips === s.v.sentences && s.v.timed === "voice" && /Voice ready: Lily/.test(s.text), `video: every sentence already voiced, the briefing timed from its clips (${s.v.clips} of ${s.v.sentences}; ${s.v.timed}; "${s.text}")`);
  check(s.total <= 181, `video: with real seconds it still runs three minutes or less (${Math.round(s.total)} s)`);
  const modelAsked = asked.filter((x) => /model_quantized/.test(x)).length;
  await page.click("#start");
  await page.waitForTimeout(4000);
  const p = await page.evaluate(() => ({ t: window.__video.time(), holding: window.__video.voice.holding(), caption: document.querySelector("#caption span").textContent }));
  check(p.t > 3 && !p.holding, `video: it plays straight away with the voice (${p.t.toFixed(1)} s in 4 s; caption "${p.caption.slice(0, 50)}")`);
  check(asked.filter((x) => /model_quantized/.test(x)).length === modelAsked, "video: nothing downloaded again (the model came from the browser's cache)");
  await page.click("#play"); // pause
  check(!errors.length, `report and video: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  await page.screenshot({ path: `${OUT}/desktop-ready.png` });
  await ctx.close();
}

// 2. Automatic, straight to the briefing on a desktop with nothing stored: it voices as it goes and waits when behind.
{
  const { ctx, page, errors } = await context({ auto: true });
  await page.goto(videoUrl);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  await page.click("#start");
  let held = false, texts = new Set();
  for (let i = 0; i < 90; i++) {
    const s = await state(page);
    texts.add(s.text.replace(/\d+/g, "N"));
    if (s.v.holding) held = true;
    if (s.v.clips >= 4 && s.t > 8) break;
    await page.waitForTimeout(1000);
  }
  const s = await state(page);
  check(s.v.clips >= 4 && s.t > 3, `fresh desktop: it voices as it plays (${s.v.clips} clips, ${s.t.toFixed(1)} s in)`);
  check(held && [...texts].some((x) => /Waiting for the voice|Downloading the voice|Starting the voice/.test(x)), `fresh desktop: it waited for the voice rather than run ahead silent, and said so (${[...texts].slice(0, 4).join(" / ")})`);
  check(/Voicing runs at/.test(s.text), `fresh desktop: the speed on this machine is shown ("${s.text}")`);
  check(!errors.length, `fresh desktop: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  await page.screenshot({ path: `${OUT}/desktop-voicing.png` });
  await ctx.close();
}

// 3. By choice (Rob, 4 Dec), on a desktop and a phone: the report voices nothing, the briefing plays silent with
// captions, nothing heavy is fetched until the presenter is asked for, and the narration is made beside the player.
for (const phone of [false, true]) {
  const tag = phone ? "phone" : "desktop";
  const { ctx, page, asked, errors } = await context({ phone });
  await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}#${code}`);
  await page.waitForFunction(() => window.__report?.ready, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  const rep = await page.evaluate(() => ({ note: document.querySelector("#views .voice-note")?.textContent || "", voice: window.__report.voice || null }));
  check(!rep.note && !rep.voice && !asked.some((x) => /onnx|voices/.test(x)), `${tag} by choice: the report voices nothing (${rep.note || "no note"}; ${asked.join(", ") || "nothing fetched"})`);
  await page.goto(videoUrl);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const b = await page.evaluate(() => { const x = document.getElementById("voice-on"); return { hidden: x.hidden, text: x.textContent, h: x.getBoundingClientRect().height }; });
  const s = await state(page);
  check(!b.hidden && b.text === "Play with voice" && b.h >= (phone ? 44 : 30) && /93 MB download, once/.test(s.text) && s.v.failed, `${tag} by choice: it offers Play with voice and plays silent until asked ("${b.text}", ${Math.round(b.h)} px; "${s.text}")`);
  check(!asked.some((x) => /onnx|voices/.test(x)), `${tag} by choice: nothing but the manifest fetched before the press (${asked.join(", ")})`);
  await page.screenshot({ path: `${OUT}/${tag}-ask.png` });
  // Since 4 Dec afternoon (Rob and a design review): the narration is made beside the player, which never locks.
  const bar = () => page.evaluate(() => ({ prep: window.__video.voice.prep(), button: document.getElementById("voice-on").hidden ? "" : document.getElementById("voice-on").textContent, progress: !document.getElementById("voice-progress").hidden, playOn: !document.getElementById("play").disabled && !document.getElementById("again").disabled && !document.getElementById("start").disabled, playing: document.getElementById("play").textContent === "Pause", text: document.getElementById("voice-state").textContent, t: window.__video.time(), failed: window.__video.voice.failed() }));
  await page.click("#voice-on");
  await page.waitForTimeout(400);
  let v = await bar();
  check(v.prep === "running" && v.button === "Cancel" && v.progress && v.playOn && !v.playing && !/sentence/i.test(v.text), `${tag} by choice: the press starts the voice beside the player: Cancel, a progress bar, Play still works, no talk of sentences ("${v.text}")`);
  await page.screenshot({ path: `${OUT}/${tag}-preparing.png` });
  if (!phone) {
    await page.click("#voice-on");
    await page.waitForTimeout(300);
    v = await bar();
    check(v.prep === "stopped" && v.button === "Play with voice" && !v.progress && !/earlier|finish/i.test(v.text), `desktop by choice: Cancel stops it and offers the same Play with voice ("${v.text}")`);
    await page.click("#voice-on");
    await page.waitForTimeout(300);
    v = await bar();
    check(v.prep === "running" && v.button === "Cancel", "desktop by choice: Play with voice starts it again");
    // Asked for and left alone: when it's ready it plays from the start with the voice, with no second press.
    await page.waitForFunction(() => window.__video.voice.prep() === "ready", null, { timeout: 400000 });
    await page.waitForTimeout(800);
    v = await bar();
    check(v.playing && !v.failed && v.t < 3 && !v.button, `desktop by choice: when it's ready it plays by itself with the voice (${v.t.toFixed(1)} s in; "${v.text}")`);
    await page.screenshot({ path: `${OUT}/desktop-autoplay.png` });
    await ctx.close();
    continue;
  }
  // Watch silent meanwhile: it plays and doesn't wait for the voice.
  await page.click("#play");
  await page.waitForTimeout(2500);
  v = await bar();
  check(v.playing && v.t > 1.5 && v.failed, `${tag} by choice: Play meanwhile plays silent with captions (${v.t.toFixed(1)} s in)`);
  await page.waitForFunction(() => window.__video.voice.prep() === "ready", null, { timeout: 400000 });
  v = await bar();
  check(v.button === "Play from the start with voice" && v.failed && v.t > 1.5, `${tag} by choice: ready while it played silent: offered from the start, not switched under it (${v.playing ? "still playing" : "ended"}, ${v.t.toFixed(0)} s; "${v.text}")`);
  await page.screenshot({ path: `${OUT}/${tag}-ready.png` });
  await page.click("#voice-on");
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ playing: document.getElementById("play").textContent === "Pause", t: window.__video.time(), hidden: document.getElementById("voice-on").hidden, clips: window.__video.voice.clips(), n: window.__video.voice.sentences(), failed: window.__video.voice.failed() }));
  check(asked.includes("onnx/model_quantized.onnx") && after.playing && after.hidden && !after.failed && after.clips === after.n && after.t < 2, `${tag} by choice: then it plays from the start with the voice (${after.clips} of ${after.n} sentences, ${after.t.toFixed(1)} s in)`);
  // Watched to the end: it never stops to wait for a sentence.
  let held = 0, looks = 0, end = { t: 0, total: 1 };
  for (const t0 = Date.now(); Date.now() - t0 < 300000; looks++) {
    await page.waitForTimeout(500);
    end = await page.evaluate(() => ({ t: window.__video.time(), total: window.__video.total, holding: window.__video.voice.holding(), playing: document.getElementById("play").textContent === "Pause" }));
    if (end.holding) held++;
    if (!end.playing) break;
  }
  check(!held && end.t > end.total - 1, `${tag} by choice: and it plays to the end without stopping to wait for the voice (${end.t.toFixed(0)} of ${end.total.toFixed(0)} s; held in ${held} of ${looks} looks)`);
  check(!errors.length, `${tag} by choice: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  await ctx.close();
}

// 4. A file that doesn't match its checksum is thrown away, and the briefing plays silent and says why.
{
  const { ctx, page } = await context({ tamper: "config.json", auto: true });
  await page.goto(videoUrl);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  await page.waitForFunction(() => window.__video.voice.failed(), null, { timeout: 180000 });
  const s = await state(page);
  check(/silent with captions/.test(s.text) && /checksum/.test(s.text), `checksum: a changed file isn't used; it plays silent and says why ("${s.text}")`);
  await page.click("#start");
  await page.waitForTimeout(2000);
  check((await state(page)).t > 1.2, "checksum: and it still plays");
  await ctx.close();
}

await browser.close();
server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);

// The stand-in, built from GitHub (kokoro-onnx's release; the weights are Kokoro-82M, Apache 2.0):
//   mkdir -p /tmp/ko /tmp/voice-standin/onnx /tmp/voice-standin/voices
//   curl -sL -o /tmp/voice-standin/onnx/model_quantized.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx
//   curl -sL -o /tmp/ko/voices.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
//   python3 -c "import numpy as n; z=n.load('/tmp/ko/voices.bin'); [z[v].astype('float32').tofile(f'/tmp/voice-standin/voices/{v}.bin') for v in ('bf_lily','bm_daniel')]"
//   git clone --depth 1 https://github.com/thewh1teagle/kokoro-onnx /tmp/ko/src && then tokenizer.json as { model: { vocab } } from that config's vocab and a small config.json, as the hosted folder has
//   then a manifest.json of { files: [{ path, bytes, sha256 }], total_bytes } over those four files.
