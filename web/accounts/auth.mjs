// Sign-in for Tobler accounts (accounts step 3, H27; design: the claude.ai project's
// claude/place-model-design-2026-12-17.md, sections 9 to 11). Magic links and sessions, held by tobler-web.
//
//   POST /auth/link     { email } → a sign-in link by email. Single use, 15 minutes, stored hashed. Limited per IP
//                       (Cloudflare's rate-limiting binding) and per email (counted in D1).
//   POST /auth/code     { email, code } → signs in the tab that asked (20 Dec, Rob: the link opens wherever the mail app
//                       sends it, a normal window when he worked in a private one, so the sites there never moved in).
//                       The same email carries a 6-digit code for the newest link; 5 tries, then that code is spent.
//   GET  /auth/verify   ?t=… → a page with one button. The link itself changes nothing: mail scanners open links
//                       before people do, and a GET that used the token would burn it.
//   POST /auth/verify   the button: uses the token, finds or makes the account, starts a session, sets the cookie.
//   GET  /auth/me       { available, signed_in, email, id }. available: false where accounts aren't connected (the
//                       release today), so the page hides sign-in there and works exactly as before. id: the account's
//                       random id (step 6: the page remembers per account which browser projects it was asked about).
//   POST /auth/signout  ends the session and clears the cookie.
//
// The session: a random token in an HttpOnly, Secure, SameSite=Lax cookie with the __Host- prefix (this host only,
// path /); D1 keeps only its SHA-256. Every write (any method but GET and HEAD) must come from this origin: an Origin
// header equal to the page's, and Sec-Fetch-Site same-origin where the browser sends it. A missing Origin is refused.
//
// `deps`: { db, mailer, limiter, now, from } so the tests run it on node:sqlite with a fake mailer and clock.
//   db:      { all(sql, ...p) → rows, run(sql, ...p) → { changes } } (fromD1 below, or node:sqlite in tests)
//   mailer:  { send({ to, from, subject, text, html }) } (Cloudflare Email Service's binding has this shape)
//   limiter: { limit({ key }) → { success } } or null (Cloudflare's rate-limiting binding)

import { ACCOUNT_HEADER, NOBODY } from "../../js/accountfetch.js";

export const COOKIE = "__Host-tobler_session";
export const LINK_MINUTES = 15;
export const SESSION_DAYS = 30;
// Per email: 3 links in any 15 minutes, 10 in a day. Enough for a person whose mail is slow; useless for flooding an inbox.
export const PER_EMAIL = { window_min: 15, max: 3, day_max: 10 };
export const CODE_TRIES = 5;
const EMAIL = /^[^\s@<>()",;:\\[\]]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const enc = new TextEncoder();
export async function sha256hex(s) {
  const b = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32))); // 43 characters, 256 bits
// Six digits, uniform (rejection sampling, so no digit is likelier), for the email beside the link.
export function randomCode() { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= 4294000000); return String(a[0] % 1e6).padStart(6, "0"); }
const codeHash = (email, code) => sha256hex(`code:${email}:${code}`);
const CODE = /^\d{6}$/;
const userId = () => "u_" + b64url(crypto.getRandomValues(new Uint8Array(16))).slice(0, 22);

/** D1 → the adapter. */
export const fromD1 = (d1) => ({
  all: async (sql, ...p) => (await d1.prepare(sql).bind(...p).all()).results || [],
  run: async (sql, ...p) => ({ changes: (await d1.prepare(sql).bind(...p).run()).meta?.changes ?? 0 }),
});

export const normalEmail = (e) => {
  const s = String(e ?? "").trim().toLowerCase();
  return s.length <= 254 && EMAIL.test(s) ? s : null;
};

const HEAD = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "same-origin" };
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...HEAD, ...extra } });
const iso = (ms) => new Date(ms).toISOString();

/** Is this write from the page's own origin? GET and HEAD aren't writes. */
export function sameOrigin(request) {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) return false;
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin";
}

export function readCookie(request, name = COOKIE) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
const setCookie = (token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

/** The signed-in user for this request, or null. Reads only; never writes. */
export async function sessionUser(db, request, now = Date.now()) {
  const token = readCookie(request);
  if (!token || !TOKEN.test(token)) return null;
  const [row] = await db.all(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.hash = ? AND s.expires_at > ? AND u.deleted_at IS NULL`, await sha256hex(token), iso(now));
  return row ? { id: row.id, email: row.email, subject: `user:${row.id}` } : null;
}

/**
 * Who a request about an account is from: { user } or { refused: Response }. The one way a route asks (F158, 25 Dec).
 * The session alone says who it is. The page also names the account it loaded with (js/accountfetch.js), and that can
 * only refuse: the cookie is shared by every tab, so another tab may have signed in as someone else since.
 *   the name is the session's user, or no name (a page from before 25 Dec)  → { user } (null when signed out)
 *   another account's session                                               → 412 "other-account"
 *   a name, and no session                                                  → 401 "signed-out"
 *   "none" (the page loaded signed out) with a session                      → 412; with `anonymous`, { user: null }: the
 *                                                                             request is served as the signed-out page's
 */
export async function accountRequest(db, request, { now = Date.now(), anonymous = false } = {}) {
  const user = await sessionUser(db, request, now);
  const named = request.headers.get(ACCOUNT_HEADER);
  if (!named || (user && named === user.id)) return { user };
  if (named === NOBODY && (!user || anonymous)) return { user: null };
  return { user: null, refused: user
    ? json({ error: "This browser is now signed in to a different account, so nothing was changed.", reason: "other-account" }, 412)
    : json({ error: "You're no longer signed in, so nothing was changed.", reason: "signed-out" }, 401) };
}

// The email: a plain, well-formed message from the address the link points to, with a text part that matches the HTML.
// Spam filters weigh the sending domain's age and reputation far more than wording, but they also mark down mail that's
// HTML-only, a bare link, or shouty; so: full sentences, one link, the host named, no "click here".
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function linkMail(link, host, at = Date.now(), code = null) {
  const until = new Date(at + LINK_MINUTES * 60e3).toISOString().slice(11, 16);
  const subject = "Sign in to Tobler";
  const text = [
    "Hello,",
    "",
    `Here is the link to sign in to Tobler at ${host}:`,
    "",
    link,
    "",
    ...(code ? [`Or type this code in the Tobler window where you asked: ${code}`, ""] : []),
    `${code ? "Either works" : "It works"} once, until ${until} UTC (${LINK_MINUTES} minutes after you asked for it). The link opens a page with a Sign in button.`,
    "",
    "If you didn't ask to sign in, you can delete this email. Nothing happens unless the link or the code is used.",
    "",
    "Tobler",
    "https://asktobler.com",
    "",
  ].join("\n");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>`
    + `<body style="margin:0;padding:0;background:#f3f6f6;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6f6;"><tr><td align="center" style="padding:32px 16px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #d6dfe0;border-radius:14px;">`
    + `<tr><td style="padding:28px 28px 8px;font:16px/1.5 'Public Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:#15303c;">`
    + `<p style="margin:0 0 18px;font-weight:700;font-size:18px;">Tobler</p>`
    + `<p style="margin:0 0 14px;">Hello,</p>`
    + `<p style="margin:0 0 22px;">Here is the link to sign in to Tobler at ${esc(host)}.</p>`
    + `<p style="margin:0 0 22px;"><a href="${esc(link)}" style="display:inline-block;background:#15303c;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:10px;">Sign in to Tobler</a></p>`
    + (code ? `<p style="margin:0 0 6px;">Or type this code in the Tobler window where you asked:</p><p style="margin:0 0 22px;font:700 26px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:4px;color:#15303c;">${code}</p>` : "")
    + `<p style="margin:0 0 14px;color:#536a75;font-size:14px;">${code ? "Either works" : "It works"} once, until ${until} UTC (${LINK_MINUTES} minutes after you asked for it).</p>`
    + `<p style="margin:0 0 22px;color:#536a75;font-size:14px;">If you didn't ask to sign in, you can delete this email. Nothing happens unless the link or the code is used.</p>`
    + `</td></tr></table>`
    + `<p style="margin:16px 0 0;font:13px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#536a75;">Tobler · <a href="https://asktobler.com" style="color:#2b6a80;">asktobler.com</a></p>`
    + `</td></tr></table></body></html>`;
  return { subject, text, html };
}

// The pages sign-in shows (the link's page, and what goes wrong): Tobler's own stylesheet and brand bar, as the report
// and briefing pages have, so they look like the rest of Tobler.
const page = (title, body) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">`
  + `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex, nofollow">`
  + `<title>${title} · Tobler</title><link rel="icon" href="/img/tobler.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/base.css">`
  + `<style>main{min-height:calc(100vh - 60px);display:grid;place-items:center;padding:24px 16px}`
  + `.card{width:100%;max-width:26rem;background:#fff;border:1px solid var(--rule);border-radius:14px;padding:26px 26px 22px;box-shadow:0 1px 3px rgba(21,48,60,.06)}`
  + `h1{font-size:20px;margin:0 0 10px}.card p{margin:0 0 14px}.small{font-size:13.5px;color:var(--ink-2)}`
  + `.card button.primary{width:100%;padding:11px 14px;font-size:15px;font-weight:600}</style></head>`
  + `<body><header class="bar"><a class="brand" href="/"><img src="/img/tobler.svg" alt="">Tobler</a></header>`
  + `<main><div class="card"><h1>${title}</h1>${body}</div></main></body></html>`,
  { headers: { "content-type": "text/html; charset=utf-8", ...HEAD,
    "content-security-policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'" } });
const askAgain = `<p class="small">Ask for a new one from Settings in <a href="/">Tobler</a>.</p>`;

// Finds or makes the account for an email and starts a session: the session token, or null for an account being deleted.
async function startSession(db, email, now) {
  await db.run("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING", userId(), email, iso(now));
  const [user] = await db.all("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL", email);
  if (!user) return null;
  const session = randomToken();
  await db.run("INSERT INTO sessions (hash, user_id, created_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?)",
    await sha256hex(session), user.id, iso(now), iso(now + SESSION_DAYS * 864e5), iso(now));
  return session;
}

export async function handleAuth(request, deps) {
  const url = new URL(request.url);
  const { db, mailer, limiter, now = Date.now(), from = "Tobler <sign-in@asktobler.com>" } = deps;
  const path = url.pathname;
  if (!db) return path === "/auth/me" ? json({ available: false, signed_in: false }) : json({ error: "Accounts aren't open here." }, 404);
  if (!sameOrigin(request)) return json({ error: "Sign-in only works from Tobler's own pages." }, 403);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";

  if (path === "/auth/me" && request.method === "GET") {
    const u = await sessionUser(db, request, now);
    return json({ available: true, signed_in: !!u, ...(u ? { email: u.email, id: u.id } : {}) });
  }

  if (path === "/auth/link" && request.method === "POST") {
    if (limiter && !(await limiter.limit({ key: `link:${ip}` })).success) return json({ error: "Too many sign-in links asked for. Wait a minute and try again." }, 429);
    let body = null;
    try { body = await request.json(); } catch { /* below */ }
    const email = normalEmail(body?.email);
    if (!email) return json({ error: "That doesn't look like an email address." }, 400);
    const [{ recent, today }] = await db.all(
      "SELECT SUM(created_at > ?) AS recent, COUNT(*) AS today FROM login_tokens WHERE email = ? AND created_at > ?",
      iso(now - PER_EMAIL.window_min * 60e3), email, iso(now - 24 * 3600e3));
    if ((recent || 0) >= PER_EMAIL.max || (today || 0) >= PER_EMAIL.day_max) return json({ error: "Several links have gone to that address already. Use the newest, or wait a while." }, 429);
    const token = randomToken(), code = randomCode();
    await db.run("INSERT INTO login_tokens (hash, email, created_at, expires_at, code_hash, tries) VALUES (?, ?, ?, ?, ?, 0)",
      await sha256hex(token), email, iso(now), iso(now + LINK_MINUTES * 60e3), await codeHash(email, code));
    const link = `${url.origin}/auth/verify?t=${token}`;
    try {
      await mailer.send({ to: email, from, ...linkMail(link, url.host, now, code) });
    } catch (e) {
      return json({ error: "The sign-in email couldn't be sent.", code: e?.code || null }, 502);
    }
    return json({ ok: true, sent_to: email, minutes: LINK_MINUTES });
  }

  // The code from the email, typed in the tab that asked: the newest unused link for that address, counted per try
  // before it's compared, so a wrong guess can't be retried past CODE_TRIES. The link and its code are one: either
  // spends both.
  if (path === "/auth/code" && request.method === "POST") {
    if (limiter && !(await limiter.limit({ key: `code:${ip}` })).success) return json({ error: "Too many tries. Wait a minute and try again." }, 429);
    let body = null;
    try { body = await request.json(); } catch { /* below */ }
    const email = normalEmail(body?.email), code = String(body?.code ?? "").replace(/\s+/g, "");
    if (!email || !CODE.test(code)) return json({ error: "Type the 6-digit code from the email." }, 400);
    const [row] = await db.all(
      `UPDATE login_tokens SET tries = tries + 1 WHERE hash = (SELECT hash FROM login_tokens WHERE email = ? AND used_at IS NULL
         AND expires_at > ? AND code_hash IS NOT NULL ORDER BY created_at DESC LIMIT 1) AND tries < ? RETURNING hash, code_hash, tries`,
      email, iso(now), CODE_TRIES);
    const spent = { error: "That code has expired or been used. Ask for a new email." };
    if (!row) return json(spent, 400);
    if (row.code_hash !== await codeHash(email, code)) {
      const left = CODE_TRIES - row.tries;
      return json({ error: left > 0 ? `That code isn't right (use the newest email). ${left} ${left === 1 ? "try" : "tries"} left.` : "That code isn't right, and it can't be tried again. Ask for a new email." }, 400);
    }
    const [hit] = await db.all("UPDATE login_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL RETURNING email", iso(now), row.hash);
    if (!hit) return json(spent, 400);
    const session = await startSession(db, hit.email, now);
    if (!session) return json({ error: "This account is being deleted, so it can't be signed in to." }, 403);
    return json({ ok: true }, 200, { "set-cookie": setCookie(session, SESSION_DAYS * 86400) });
  }

  if (path === "/auth/verify" && request.method === "GET") {
    const t = url.searchParams.get("t") || "";
    if (!TOKEN.test(t)) return page("This sign-in link isn't right", `<p>Part of it may have been cut off on the way.</p>${askAgain}`);
    return page("Sign in to Tobler", `<p>You're signing in on this device.</p><form method="post" action="/auth/verify"><input type="hidden" name="t" value="${t}"><p><button class="primary">Sign in</button></p></form>`
      + `<p class="small">The link works once, for ${LINK_MINUTES} minutes from when it was sent.</p>`);
  }

  if (path === "/auth/verify" && request.method === "POST") {
    if (limiter && !(await limiter.limit({ key: `verify:${ip}` })).success) return page("Too many tries", `<p>Wait a minute and use the link again.</p>`);
    let t = "";
    try { t = String((await request.formData()).get("t") || ""); } catch { /* below */ }
    const bad = page("This sign-in link has been used or has expired", `<p>Each link works once, for ${LINK_MINUTES} minutes.</p>${askAgain}`);
    if (!TOKEN.test(t)) return bad;
    // Used and checked in one statement, so two clicks can't both win.
    const [hit] = await db.all("UPDATE login_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
      iso(now), await sha256hex(t), iso(now));
    if (!hit) return bad;
    const session = await startSession(db, hit.email, now);
    if (!session) return page("This account is being deleted", `<p>It can't be signed in to.</p><p class="small"><a href="/">Go to Tobler</a></p>`);
    return new Response(null, { status: 303, headers: { location: "/", ...HEAD, "set-cookie": setCookie(session, SESSION_DAYS * 86400) } });
  }

  if (path === "/auth/signout" && request.method === "POST") {
    const token = readCookie(request);
    if (token && TOKEN.test(token)) await db.run("DELETE FROM sessions WHERE hash = ?", await sha256hex(token));
    return json({ ok: true }, 200, { "set-cookie": setCookie("", 0) });
  }

  return json({ error: "Not found" }, 404);
}
