// A made-up person's hands and eyes on the live preview, for played-through conversations (Rob, 23 Dec 2026; how a chat
// runs one, and the tester's brief: claude/reviewers.md, "The simulated user"). It reaches the real model and data, so
// it costs a little and isn't a check: browser-flow is the check. Session logs are turned off, so it isn't counted as a
// real visitor. The tester sees only the screenshots; what the page believes goes to <dir>/hidden.jsonl.
//   node scripts/journey.mjs open                 a fresh browser on beta.asktobler.com
//   … look | say "words" | click "Button text" | tap x y [x y …] | key Escape | scroll up|down | wait 10
//   node scripts/journey.mjs close
// JOURNEY_DIR (default /tmp/journey), JOURNEY_URL. "agree" in the hidden log means every part of the page names the same
// site, not that it's the right one: read it beside the words the tester typed.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { siteInFocus } from "./site-in-focus.mjs";

const DIR = process.env.JOURNEY_DIR || "/tmp/journey", URL_ = process.env.JOURNEY_URL || "https://beta.asktobler.com/", PORT = 9333;
const [cmd, ...args] = process.argv.slice(2);
const pidFile = `${DIR}/pid`, countFile = `${DIR}/n`;
const stop = () => { if (existsSync(pidFile)) { try { process.kill(+readFileSync(pidFile, "utf8")); } catch { /* gone */ } rmSync(pidFile); } };
if (cmd === "close") { stop(); process.exit(0); }
if (cmd === "open") {
  stop();
  mkdirSync(DIR, { recursive: true });
  for (const f of ["profile", "n", "hidden.jsonl"]) rmSync(`${DIR}/${f}`, { recursive: true, force: true });
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const c = spawn(process.env.CHROME || "/usr/bin/google-chrome", ["--headless=new", "--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", `--remote-debugging-port=${PORT}`, `--user-data-dir=${DIR}/profile`, "--window-size=1280,820", ...(proxy ? [`--proxy-server=${proxy}`] : []), "about:blank"], { stdio: "ignore", detached: true });
  c.unref(); writeFileSync(pidFile, String(c.pid));
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
}
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`), ctx = browser.contexts()[0], host = new URL(URL_).host;
const page = ctx.pages().find((p) => p.url().includes(host)) || ctx.pages()[0];
await page.setViewportSize({ width: 1280, height: 820 });
let problem = "";
try {
  if (cmd === "open") {
    await ctx.addInitScript(() => { try { localStorage.setItem("tobler.shareSessions", "no"); } catch { /* blocked */ } });
    await page.goto(URL_, { timeout: 90000 });
    await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 90000 });
    await page.waitForTimeout(3000);
  } else if (cmd === "say") { await page.fill("#say", args.join(" ")); await page.press("#say", "Enter"); }
  else if (cmd === "click") {
    const words = args.join(" ");
    let l = page.getByRole("button", { name: words }).filter({ visible: true });
    if (!(await l.count())) l = page.getByText(words).filter({ visible: true });
    if (!(await l.count())) throw new Error("nothing visible called that");
    await l.last().click({ timeout: 5000 });
  } else if (cmd === "tap") {
    const at = args.map(Number);
    for (let i = 0; i < at.length; i += 2) { await page.mouse.move(at[i], at[i + 1], { steps: 4 }); await page.mouse.click(at[i], at[i + 1]); await page.waitForTimeout(400); }
  } else if (cmd === "key") await page.keyboard.press(args[0]);
  else if (cmd === "scroll") { await page.mouse.move(220, 350); await page.mouse.wheel(0, args[0] === "up" ? -350 : 350); }
  else if (cmd === "wait") await page.waitForTimeout(Math.min(60, +args[0] || 5) * 1000);
  else if (cmd !== "look") throw new Error(`no such action: ${cmd}`);
} catch (e) { problem = String(e.message).split("\n")[0]; }
await page.waitForTimeout(900);
await page.waitForFunction(() => !document.getElementById("ask")?.classList.contains("busy"), null, { timeout: 240000 }).catch(() => { problem += " (Tobler still working after 4 minutes)"; });
await page.waitForTimeout(1200);
const n = existsSync(countFile) ? +readFileSync(countFile, "utf8") + 1 : 1;
writeFileSync(countFile, String(n));
const shot = `${DIR}/step-${String(n).padStart(2, "0")}.png`;
await page.screenshot({ path: shot, timeout: 120000 });
const focus = await siteInFocus(page).catch((e) => ({ error: e.message }));
const turns = await page.evaluate(() => (window.toblerLog || []).map((t) => ({ user: t.user, reply: t.reply, usage: t.usage })));
appendFileSync(`${DIR}/hidden.jsonl`, JSON.stringify({ n, cmd, args, problem, ...focus, turns: turns.length, last: turns.at(-1) || null }) + "\n");
console.log(problem ? `That didn't work: ${problem}` : "done", `\nscreen: ${shot}`);
await browser.close();
