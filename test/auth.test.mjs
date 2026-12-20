// Accounts step 3: sign-in links and sessions (web/accounts/auth.mjs) on the D1 schema in an in-memory SQLite, with a
// fake mailer, a fake rate limiter and a clock. A used or expired link fails; a cross-origin write is refused; links are
// stored hashed and limited per email and per IP; the cookie is HttpOnly, Secure, SameSite=Lax; sign-out ends the
// session on the server; where accounts aren't connected, nothing changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleAuth, sessionUser, sha256hex, normalEmail, COOKIE, LINK_MINUTES, CODE_TRIES, randomCode } from "../web/accounts/auth.mjs";
import worker from "../web/worker.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = {
  all: async (q, ...p) => sql.prepare(q).all(...p),
  run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }),
};
const ORIGIN = "https://beta.asktobler.com";
const outbox = [];
const mailer = { send: async (m) => { outbox.push(m); return { messageId: `m${outbox.length}` }; } };
let ipAllowed = true;
const limiter = { asked: [], limit: async ({ key }) => { limiter.asked.push(key); return { success: ipAllowed }; } };
let clock = Date.parse("2026-12-17T20:00:00Z");
const deps = () => ({ db, mailer, limiter, now: clock });

const req = (path, { method = "GET", origin = ORIGIN, site, cookie, json, form } = {}) => {
  const headers = new Headers({ "cf-connecting-ip": "203.0.113.9" });
  if (origin) headers.set("origin", origin);
  if (site) headers.set("sec-fetch-site", site);
  if (cookie) headers.set("cookie", cookie);
  let body;
  if (json) { headers.set("content-type", "application/json"); body = JSON.stringify(json); }
  if (form) { headers.set("content-type", "application/x-www-form-urlencoded"); body = new URLSearchParams(form).toString(); }
  return new Request(ORIGIN + path, { method, headers, body });
};
const askLink = (email, opts = {}) => handleAuth(req("/auth/link", { method: "POST", json: { email }, ...opts }), deps());
const tokenIn = (mail) => /\/auth\/verify\?t=([A-Za-z0-9_-]{43})/.exec(mail.text)[1];
const use = (t, opts = {}) => handleAuth(req("/auth/verify", { method: "POST", form: { t }, ...opts }), deps());
const cookieOf = (res) => /^([^;]+)/.exec(res.headers.get("set-cookie") || "")?.[1];
const me = async (cookie) => (await handleAuth(req("/auth/me", { cookie }), deps())).json();

await test("an email address is cleaned and checked", async () => {
  assert.equal(normalEmail("  Rob@Example.COM "), "rob@example.com");
  for (const bad of ["", "rob", "rob@", "@x.com", "a b@x.com", "rob@x", "<rob@x.com>", "x".repeat(250) + "@x.com", null]) assert.equal(normalEmail(bad), null, String(bad));
  const r = await askLink("not an email");
  assert.equal(r.status, 400);
  assert.equal(outbox.length, 0);
});

let token, cookie;
await test("asking for a link sends one email; only the token's hash is stored, with a 15-minute expiry", async () => {
  const r = await askLink("Rob@Example.com");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, sent_to: "rob@example.com", minutes: LINK_MINUTES });
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].to, "rob@example.com");
  assert.match(outbox[0].from, /@asktobler\.com>$/);
  token = tokenIn(outbox[0]);
  assert.equal(outbox[0].subject, "Sign in to Tobler");
  assert.match(outbox[0].text, /sign in to Tobler at beta\.asktobler\.com:\n\nhttps:\/\/beta\.asktobler\.com\/auth\/verify\?t=/);
  assert.match(outbox[0].text, /until 20:15 UTC/, "the time it stops working, in clock time");
  assert.ok(outbox[0].html.startsWith("<!doctype html>") && outbox[0].html.includes(`href="https://beta.asktobler.com/auth/verify?t=${tokenIn(outbox[0])}"`), "a whole HTML message with the same link");
  assert.equal((outbox[0].html.match(/auth\/verify/g) || []).length, 1, "one link to sign in, not several");
  const rows = sql.prepare("SELECT * FROM login_tokens").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].hash, await sha256hex(token));
  assert.ok(!JSON.stringify(rows).includes(token), "the token itself is stored nowhere");
  assert.equal(Date.parse(rows[0].expires_at) - Date.parse(rows[0].created_at), 15 * 60e3);
  assert.deepEqual(limiter.asked, ["link:203.0.113.9", "link:203.0.113.9"], "both asks counted per IP, the bad address too");
});

await test("opening the link changes nothing: it shows a button (mail scanners open links first)", async () => {
  const r = await handleAuth(req(`/auth/verify?t=${token}`), deps());
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<form method="post" action="\/auth\/verify">/);
  assert.match(html, /<link rel="stylesheet" href="\/css\/base\.css">/, "Tobler's own look");
  assert.equal(sql.prepare("SELECT used_at FROM login_tokens").get().used_at, null);
  assert.match(r.headers.get("content-security-policy"), /form-action 'self'/);
});

await test("the button signs in: an account is made, a session starts, the cookie is HttpOnly, Secure, SameSite=Lax", async () => {
  const r = await use(token);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "/");
  const set = r.headers.get("set-cookie");
  assert.match(set, new RegExp(`^${COOKIE}=[A-Za-z0-9_-]{43};`));
  for (const part of ["Path=/", "HttpOnly", "Secure", "SameSite=Lax", `Max-Age=${30 * 86400}`]) assert.ok(set.includes(part), part);
  assert.ok(!/Domain=/i.test(set), "host-only cookie");
  cookie = cookieOf(r);
  const who = await me(cookie);
  assert.deepEqual({ ...who, id: undefined }, { available: true, signed_in: true, email: "rob@example.com", id: undefined });
  assert.match(who.id, /^[A-Za-z0-9_-]{4,64}$/, "/auth/me names the account's id (step 6)");
  const s = sql.prepare("SELECT * FROM sessions").all();
  assert.equal(s.length, 1);
  assert.equal(s[0].hash, await sha256hex(cookie.split("=")[1]), "only the session's hash is kept");
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM users").get().c, 1);
});

await test("a used link fails, and signs nobody in", async () => {
  const r = await use(token);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /used or has expired/);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM sessions").get().c, 1);
});

await test("an expired link fails (16 minutes on); one used at 14 minutes works", async () => {
  clock += 60 * 60e3;
  await askLink("ana@example.com");
  const late = tokenIn(outbox.at(-1));
  clock += 16 * 60e3;
  const r = await use(late);
  assert.match(await r.text(), /used or has expired/);
  assert.equal(r.headers.get("set-cookie"), null);
  await askLink("ana@example.com");
  const inTime = tokenIn(outbox.at(-1));
  clock += 14 * 60e3;
  assert.equal((await use(inTime)).status, 303);
});

await test("a made-up or malformed token fails", async () => {
  for (const t of ["x".repeat(43), "short", "", "' OR 1=1 --".padEnd(43, "a")]) assert.match(await (await use(t)).text(), /used or has expired/, t);
});

await test("a cross-origin write is refused: another site, no Origin, or Sec-Fetch-Site cross-site", async () => {
  const before = outbox.length;
  for (const opts of [{ origin: "https://evil.example" }, { origin: null }, { origin: "https://asktobler.com" }, { site: "cross-site" }, { origin: "null" }]) {
    const r = await askLink("rob@example.com", opts);
    assert.equal(r.status, 403, JSON.stringify(opts));
  }
  assert.equal(outbox.length, before, "no email sent");
  await askLink("ben@example.com");
  const t = tokenIn(outbox.at(-1));
  const r = await use(t, { origin: "https://evil.example" });
  assert.equal(r.status, 403);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.equal(sql.prepare("SELECT used_at FROM login_tokens WHERE hash = ?").get(await sha256hex(t)).used_at, null, "the link isn't spent by a refused write");
  const so = await handleAuth(req("/auth/signout", { method: "POST", cookie, origin: "https://evil.example" }), deps());
  assert.equal(so.status, 403);
  assert.equal((await me(cookie)).signed_in, true, "a cross-origin sign-out does nothing");
});

await test("links are limited per email (3 in 15 minutes) and per IP (the rate-limit binding)", async () => {
  clock += 24 * 3600e3;
  for (let i = 0; i < 3; i++) assert.equal((await askLink("cat@example.com")).status, 200);
  const r = await askLink("CAT@example.com");
  assert.equal(r.status, 429);
  clock += 16 * 60e3;
  assert.equal((await askLink("cat@example.com")).status, 200, "the window moves on");
  ipAllowed = false;
  const sent = outbox.length;
  assert.equal((await askLink("dan@example.com")).status, 429);
  assert.equal(outbox.length, sent);
  ipAllowed = true;
});

await test("a mailer failure says so and signs nobody in", async () => {
  const failing = { send: async () => { const e = new Error("no"); e.code = "E_SENDER_DOMAIN_NOT_CONFIGURED"; throw e; } };
  const r = await handleAuth(req("/auth/link", { method: "POST", json: { email: "eve@example.com" } }), { ...deps(), mailer: failing });
  assert.equal(r.status, 502);
  assert.equal((await r.json()).code, "E_SENDER_DOMAIN_NOT_CONFIGURED");
});

await test("signing out ends the session on the server, not just in the browser", async () => {
  const r = await handleAuth(req("/auth/signout", { method: "POST", cookie }), deps());
  assert.equal(r.status, 200);
  assert.match(r.headers.get("set-cookie"), /Max-Age=0/);
  assert.deepEqual(await me(cookie), { available: true, signed_in: false });
});

await test("an expired session, a deleted user's session and a forged cookie are signed out", async () => {
  await askLink("fay@example.com");
  const c = cookieOf(await use(tokenIn(outbox.at(-1))));
  assert.equal((await me(c)).signed_in, true);
  const later = clock + 31 * 864e5;
  assert.equal(await sessionUser(db, req("/auth/me", { cookie: c }), later), null);
  sql.prepare("UPDATE users SET deleted_at = ? WHERE email = 'fay@example.com'").run(new Date(clock).toISOString());
  assert.equal((await me(c)).signed_in, false);
  assert.equal((await me(`${COOKIE}=${"a".repeat(43)}`)).signed_in, false);
  assert.equal((await me("other=1")).signed_in, false);
});

await test("where accounts aren't connected (the release), /auth/me says so and nothing else answers", async () => {
  const env = { ASSETS: { fetch: async () => new Response("asset") } };
  const r = await worker.fetch(new Request("https://asktobler.com/auth/me"), env);
  assert.deepEqual(await r.json(), { available: false, signed_in: false });
  const l = await worker.fetch(new Request("https://asktobler.com/auth/link", { method: "POST", headers: { origin: "https://asktobler.com" }, body: "{}" }), env);
  assert.equal(l.status, 404);
  assert.equal(await (await worker.fetch(new Request("https://asktobler.com/"), env)).text(), "asset", "everything else as before");
});

// The code beside the link (Rob, 20 Dec: from a private window the link opened in a normal one, so the window that
// asked never signed in and its sites never moved in). Typed in the tab that asked, it signs that tab in.
const codeIn = (mail) => /type this code in the Tobler window where you asked: (\d{6})/.exec(mail.text)?.[1];
const tryCode = (email, code, opts = {}) => handleAuth(req("/auth/code", { method: "POST", json: { email, code }, ...opts }), deps());
await test("the email carries a 6-digit code too; typed in the tab that asked, it signs that tab in", async () => {
  ipAllowed = true;
  outbox.length = 0;
  await askLink("code@example.com");
  const code = codeIn(outbox.at(-1));
  assert.match(code || "", /^\d{6}$/);
  assert.match(outbox.at(-1).html, new RegExp(`>${code}</p>`), "the code in the HTML too");
  const row = sql.prepare("SELECT * FROM login_tokens WHERE email = 'code@example.com'").get();
  assert.ok(row.code_hash && !JSON.stringify(row).includes(code), "the code is stored hashed");
  const r = await tryCode("Code@Example.com", code);
  assert.equal(r.status, 200);
  const c = cookieOf(r);
  assert.equal((await me(c)).email, "code@example.com");
  assert.match(r.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await tryCode("code@example.com", code)).status, 400, "once only");
  assert.equal((await use(tokenIn(outbox.at(-1)))).status, 200, "the link page answers");
  assert.ok(!(await use(tokenIn(outbox.at(-1)))).headers.get("set-cookie"), "and the link is spent with its code");
});
await test(`a wrong code counts; after ${CODE_TRIES} the code is spent, even the right one`, async () => {
  outbox.length = 0;
  await askLink("guess@example.com");
  const code = codeIn(outbox.at(-1));
  const wrong = code === "000000" ? "111111" : "000000";
  const first = await tryCode("guess@example.com", wrong);
  assert.equal(first.status, 400);
  assert.match((await first.json()).error, new RegExp(`${CODE_TRIES - 1} tries left`));
  for (let i = 1; i < CODE_TRIES; i++) await tryCode("guess@example.com", wrong);
  const late = await tryCode("guess@example.com", code);
  assert.equal(late.status, 400);
  assert.ok(!late.headers.get("set-cookie"));
  assert.equal(sql.prepare("SELECT tries FROM login_tokens WHERE email = 'guess@example.com'").get().tries, CODE_TRIES);
});
await test("only the newest email's code works; an expired one doesn't; a code needs its address", async () => {
  outbox.length = 0;
  await askLink("two@example.com");
  const old = codeIn(outbox.at(-1));
  clock += 60e3;
  await askLink("two@example.com");
  const newer = codeIn(outbox.at(-1));
  if (old !== newer) assert.equal((await tryCode("two@example.com", old)).status, 400, "an older email's code");
  assert.equal((await tryCode("someone@example.com", newer)).status, 400, "another address");
  assert.equal((await tryCode("two@example.com", "12345")).status, 400, "five digits");
  clock += (LINK_MINUTES + 1) * 60e3;
  assert.equal((await tryCode("two@example.com", newer)).status, 400, "expired");
  const n = new Set(Array.from({ length: 2000 }, randomCode));
  assert.ok([...n].every((c) => /^\d{6}$/.test(c)) && n.size > 1990, "six digits, and they differ");
});
await test("a code can't be tried from another site", async () => {
  const r = await tryCode("x@example.com", "123456", { origin: "https://evil.example" });
  assert.equal(r.status, 403);
});

console.log(`${n} sign-in tests passed`);
