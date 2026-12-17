// Sign-in for Tobler accounts (accounts step 3, H27; design: the claude.ai project's
// claude/place-model-design-2026-12-17.md, sections 9 to 11). Magic links and sessions, held by tobler-web.
//
//   POST /auth/link     { email } → a sign-in link by email. Single use, 15 minutes, stored hashed. Limited per IP
//                       (Cloudflare's rate-limiting binding) and per email (counted in D1).
//   GET  /auth/verify   ?t=… → a page with one button. The link itself changes nothing: mail scanners open links
//                       before people do, and a GET that used the token would burn it.
//   POST /auth/verify   the button: uses the token, finds or makes the account, starts a session, sets the cookie.
//   GET  /auth/me       { available, signed_in, email }. available: false where accounts aren't connected (the
//                       release today), so the page hides sign-in there and works exactly as before.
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

export const COOKIE = "__Host-tobler_session";
export const LINK_MINUTES = 15;
export const SESSION_DAYS = 30;
// Per email: 3 links in any 15 minutes, 10 in a day. Enough for a person whose mail is slow; useless for flooding an inbox.
export const PER_EMAIL = { window_min: 15, max: 3, day_max: 10 };
const EMAIL = /^[^\s@<>()",;:\\[\]]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const enc = new TextEncoder();
export async function sha256hex(s) {
  const b = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32))); // 43 characters, 256 bits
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

function linkMail(link, host) {
  const text = `Use this link to sign in to Tobler (${host}). It works once, for ${LINK_MINUTES} minutes.\n\n${link}\n\nIf you didn't ask for it, ignore this email: nothing happens unless the link is used.\n`;
  const html = `<p>Use this link to sign in to Tobler (${host}). It works once, for ${LINK_MINUTES} minutes.</p>`
    + `<p><a href="${link}">Sign in to Tobler</a></p><p>If you didn't ask for it, ignore this email: nothing happens unless the link is used.</p>`;
  return { subject: "Your Tobler sign-in link", text, html };
}

const page = (title, body) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>`
  + `<style>body{font:16px/1.5 system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;color:#1d2430}button{font:inherit;padding:.6rem 1.2rem;border-radius:.4rem;border:0;background:#1d4f91;color:#fff;cursor:pointer}a{color:#1d4f91}</style>`
  + `<h1 style="font-size:1.3rem">${title}</h1>${body}</html>`, { headers: { "content-type": "text/html; charset=utf-8", ...HEAD,
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" } });

export async function handleAuth(request, deps) {
  const url = new URL(request.url);
  const { db, mailer, limiter, now = Date.now(), from = "Tobler <sign-in@asktobler.com>" } = deps;
  const path = url.pathname;
  if (!db) return path === "/auth/me" ? json({ available: false, signed_in: false }) : json({ error: "Accounts aren't open here." }, 404);
  if (!sameOrigin(request)) return json({ error: "Sign-in only works from Tobler's own pages." }, 403);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";

  if (path === "/auth/me" && request.method === "GET") {
    const u = await sessionUser(db, request, now);
    return json({ available: true, signed_in: !!u, ...(u ? { email: u.email } : {}) });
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
    const token = randomToken();
    await db.run("INSERT INTO login_tokens (hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)",
      await sha256hex(token), email, iso(now), iso(now + LINK_MINUTES * 60e3));
    const link = `${url.origin}/auth/verify?t=${token}`;
    try {
      await mailer.send({ to: email, from, ...linkMail(link, url.host) });
    } catch (e) {
      return json({ error: "The sign-in email couldn't be sent.", code: e?.code || null }, 502);
    }
    return json({ ok: true, sent_to: email, minutes: LINK_MINUTES });
  }

  if (path === "/auth/verify" && request.method === "GET") {
    const t = url.searchParams.get("t") || "";
    if (!TOKEN.test(t)) return page("This sign-in link isn't right", `<p>Ask for a new one from <a href="/">Tobler</a>.</p>`);
    return page("Sign in to Tobler", `<form method="post" action="/auth/verify"><input type="hidden" name="t" value="${t}"><p><button>Sign in</button></p></form>`
      + `<p style="color:#5b6470">The link works once, for ${LINK_MINUTES} minutes from when it was sent.</p>`);
  }

  if (path === "/auth/verify" && request.method === "POST") {
    if (limiter && !(await limiter.limit({ key: `verify:${ip}` })).success) return page("Too many tries", `<p>Wait a minute and use the link again.</p>`);
    let t = "";
    try { t = String((await request.formData()).get("t") || ""); } catch { /* below */ }
    const bad = page("This sign-in link has been used or has expired", `<p>Each link works once, for ${LINK_MINUTES} minutes. Ask for a new one from <a href="/">Tobler</a>.</p>`);
    if (!TOKEN.test(t)) return bad;
    // Used and checked in one statement, so two clicks can't both win.
    const [hit] = await db.all("UPDATE login_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
      iso(now), await sha256hex(t), iso(now));
    if (!hit) return bad;
    await db.run("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING", userId(), hit.email, iso(now));
    const [user] = await db.all("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL", hit.email);
    if (!user) return page("This account is being deleted", `<p>It can't be signed in to.</p>`);
    const session = randomToken();
    await db.run("INSERT INTO sessions (hash, user_id, created_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?)",
      await sha256hex(session), user.id, iso(now), iso(now + SESSION_DAYS * 864e5), iso(now));
    return new Response(null, { status: 303, headers: { location: "/", ...HEAD, "set-cookie": setCookie(session, SESSION_DAYS * 86400) } });
  }

  if (path === "/auth/signout" && request.method === "POST") {
    const token = readCookie(request);
    if (token && TOKEN.test(token)) await db.run("DELETE FROM sessions WHERE hash = ?", await sha256hex(token));
    return json({ ok: true }, 200, { "set-cookie": setCookie("", 0) });
  }

  return json({ error: "Not found" }, 404);
}
