// A made-up person's hands and eyes on the live preview, for played-through conversations (Rob, 23 Dec 2026; how a chat
// runs one, and the tester's brief: claude/reviewers.md, "The simulated user"). It reaches the real model and data, so
// it costs a little and isn't a check: browser-flow is the check. Session logs are turned off, so it isn't counted as a
// real visitor. The tester sees only the screenshots; what the page believes goes to <dir>/hidden.jsonl.
//   node scripts/journey.mjs open [phone]         a fresh browser on beta.asktobler.com (a phone: 390 x 844, touch)
//   … look | say "words" | click "Button text" | tap x y [x y …] | key Escape | scroll up|down | wait 10
//   … reload | upload <file>
//   node scripts/journey.mjs close
// JOURNEY_DIR (default /tmp/journey; one per journey, so two can run at once), JOURNEY_URL. "agree" in the hidden log
// means every part of the page names the same site, not that it's the right one: "worked_on" is the site each turn's
// tools were given, and the tester's own words are beside it.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { siteInFocus } from "./site-in-focus.mjs";

const DIR = process.env.JOURNEY_DIR || "/tmp/journey", URL_ = process.env.JOURNEY_URL || "https://beta.asktobler.com/?app=1";
const [cmd, ...args] = process.argv.slice(2);
const addr = `${DIR}/address`;
const ask = async (body) => (await fetch(readFileSync(addr, "utf8"), { method: "POST", body: JSON.stringify(body) })).text();

if (cmd === "serve") await serve(args[0] === "phone");
else if (cmd === "close") { if (existsSync(addr)) await ask({ cmd: "close" }).catch(() => {}); rmSync(addr, { force: true }); }
else {
  if (cmd === "open") {
    if (existsSync(addr)) await ask({ cmd: "close" }).catch(() => {});
    rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
    const out = openSync(`${DIR}/serve.log`, "a");
    spawn(process.execPath, [fileURLToPath(import.meta.url), "serve", ...args], { stdio: ["ignore", out, out], detached: true, env: process.env }).unref();
    for (let i = 0; i < 240 && !existsSync(addr); i++) await new Promise((r) => setTimeout(r, 500));
    if (!existsSync(addr)) { console.log(`It didn't open: ${readFileSync(`${DIR}/serve.log`, "utf8").slice(-600)}`); process.exit(1); }
  }
  console.log(await ask({ cmd, args }));
}

// One browser held open between commands, so a phone stays a phone and the page is never resized under the tester.
async function serve(phone) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"], ...(proxy ? { proxy: { server: proxy } } : {}) });
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("tobler.shareSessions", "no"); } catch { /* blocked */ } });
  const page = await ctx.newPage();
  const ready = async () => { await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 90000 }); await page.waitForTimeout(3000); };
  await page.goto(URL_, { timeout: 90000 }); await ready();
  const press = (x, y) => (phone ? page.touchscreen.tap(x, y) : page.mouse.move(x, y, { steps: 4 }).then(() => page.mouse.click(x, y)));
  const act = {
    open: async () => {}, look: async () => {},
    say: async (a) => { await page.fill("#say", a.join(" ")); await page.press("#say", "Enter"); },
    click: async (a) => {
      const words = a.join(" ");
      let l = page.getByRole("button", { name: words }).filter({ visible: true });
      if (!(await l.count())) l = page.getByText(words).filter({ visible: true });
      if (!(await l.count())) throw new Error("nothing visible called that");
      await l.last().click({ timeout: 5000 });
    },
    tap: async (a) => { const at = a.map(Number); for (let i = 0; i + 1 < at.length; i += 2) { await press(at[i], at[i + 1]); await page.waitForTimeout(400); } },
    key: (a) => page.keyboard.press(a[0]),
    scroll: async (a) => { await page.evaluate((d) => document.getElementById("conversation").scrollBy(0, d), a[0] === "up" ? -350 : 350); },
    wait: (a) => page.waitForTimeout(Math.min(60, +a[0] || 5) * 1000),
    reload: async () => { await page.reload({ timeout: 90000 }); await ready(); },
    upload: (a) => page.setInputFiles("#site-file", a[0]),
  };
  let n = 0;
  const run = async ({ cmd: c, args: a = [] }) => {
    let problem = "";
    try { if (!Object.hasOwn(act, c)) throw new Error(`no such action: ${c}`); await act[c](a); } catch (e) { problem = String(e.message).split("\n")[0]; }
    await page.waitForTimeout(900);
    await page.waitForFunction(() => !document.getElementById("ask")?.classList.contains("busy"), null, { timeout: 240000 }).catch(() => { problem += " (Tobler still working after 4 minutes)"; });
    await page.waitForTimeout(1200);
    const shot = `${DIR}/step-${String(++n).padStart(2, "0")}.png`;
    await page.screenshot({ path: shot, timeout: 120000 }).catch((e) => { problem += ` (no picture: ${String(e.message).split("\n")[0]})`; });
    const focus = await siteInFocus(page).catch((e) => ({ error: e.message }));
    const log = await page.evaluate(() => {
      const t = (window.toblerLog || []).at(-1), ws = window.__ws;
      return { turns: (window.toblerLog || []).length, status: [...ws.places.values()].map((p) => `${p.name}: ${p.status}`), last: t ? { user: t.user, reply: t.reply, error: t.error, usage: t.usage, tools: t.events.filter((e) => e.tool).map((e) => ({ tool: e.tool, input: e.input, ...(e.error ? { error: e.error } : {}) })) } : null };
    }).catch(() => ({}));
    const names = (i) => ["place", "anchor", "name", "near", "site", "a", "b"].map((k) => i?.[k]).filter((v) => typeof v === "string" && focus.sites?.includes(v));
    appendFileSync(`${DIR}/hidden.jsonl`, JSON.stringify({ n, cmd: c, args: a, problem, ...focus, worked_on: [...new Set((log.last?.tools || []).flatMap((t) => names(t.input)))], ...log }) + "\n");
    return `${problem ? `That didn't work: ${problem}` : "done"}\nscreen: ${shot}`;
  };
  let queue = Promise.resolve();
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; }).on("end", () => {
      const m = JSON.parse(body);
      if (m.cmd === "close") { res.end("closed"); browser.close().finally(() => process.exit(0)); return; }
      queue = queue.then(() => run(m)).then((t) => res.end(t), (e) => res.end(`That didn't work: ${e.message}`));
    });
  });
  server.requestTimeout = 0;
  server.listen(0, "127.0.0.1", () => writeFileSync(addr, `http://127.0.0.1:${server.address().port}/`));
}
